import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Q } from './db.ts';
import { audit, fail, guards, notify, parse, type Ctx, type User } from './http.ts';
import type { PiPayment } from './pi.ts';

const same = (a: number | string, b: number | string) => Math.abs(Number(a) - Number(b)) < 5e-8;
const event = (q: Q, paymentId: number, name: string, detail: object = {}) =>
  q('insert into payment_events(payment_id,event,detail) values($1,$2,$3)', [paymentId, name, detail]);

/** Annule un paiement non abouti et rend le stock réservé. */
export async function releasePayment(q: Q, paymentId: number) {
  const [p] = await q(`update payments set status='cancelled' where id=$1 and status in ('created','approved') returning *`, [paymentId]);
  if (!p) return;
  await event(q, p.id, 'cancelled');
  if (!p.order_id) return;
  const [o] = await q(`update orders set status='cancelled' where id=$1 and status='pending_payment' returning id`, [p.order_id]);
  if (!o) return;
  await q(`update sub_orders set status='cancelled' where order_id=$1`, [o.id]);
  await q(`update product_variants v set stock=v.stock+x.n from (
     select i.variant_id, sum(i.quantity)::int n from order_items i join sub_orders s on s.id=i.sub_order_id
     where s.order_id=$1 group by 1) x where v.id=x.variant_id`, [o.id]);
}

/** Libère les réservations abandonnées avant tout contact avec Pi. */
export const sweep = (ctx: Ctx) => ctx.db.tx(async q => {
  const stale = await q(`select id from payments where status='created' and pi_payment_id is null
     and created_at < now() - interval '30 minutes' for update skip locked limit 100`);
  for (const p of stale) await releasePayment(q, p.id);
});

async function settle(q: Q, payment: any) {
  if (payment.purpose === 'subscription') {
    // Payée une fois, valable à vie.
    await q(`insert into subscriptions(user_id,plan_id,period,starts_at,ends_at) values($1,$2,'life',now(),'9999-01-01')`,
      [payment.user_id, payment.plan_id]);
    await q(`insert into user_roles(user_id,role) values($1,'merchant') on conflict do nothing`, [payment.user_id]);
    await q(`insert into ledger_entries(account,kind,amount,payment_id) values('platform','subscription',$1,$2)`, [payment.amount, payment.id]);
    await notify(q, payment.user_id, 'subscription_paid', { amount: payment.amount });
    return;
  }
  await q(`update orders set status='paid', paid_at=now() where id=$1`, [payment.order_id]);
  const subs = await q(`update sub_orders set status='paid' where order_id=$1 returning *`, [payment.order_id]);
  for (const s of subs) {
    const entry = (account: string, kind: string, value: string) => q(
      `insert into ledger_entries(account,store_id,kind,amount,payment_id,sub_order_id) values($1,$2,$3,$4,$5,$6)`,
      [account, s.store_id, kind, value, payment.id, s.id]);
    const [{ gross, minus }] = await q(`select ($1::numeric+$2::numeric) gross, -$3::numeric minus`, [s.items_total, s.shipping_fee, s.commission]);
    await entry('merchant_pending', 'sale', gross);
    await entry('merchant_pending', 'commission', minus);
    await entry('platform', 'commission', s.commission);
    await q(`update products p set sales=sales+x.n from (select product_id, sum(quantity)::int n from order_items
       where sub_order_id=$1 group by 1) x where p.id=x.product_id`, [s.id]);
    const [store] = await q('select owner_id from stores where id=$1', [s.store_id]);
    await notify(q, store.owner_id, 'new_order', { subOrder: s.id });
  }
  await q('delete from cart_items where user_id=$1', [payment.user_id]);
  await notify(q, payment.user_id, 'order_paid', { order: payment.order_id });
}

export function paymentRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, pi } = ctx;
  const g = guards(ctx);

  /** Retrouve notre paiement et vérifie que celui de Pi lui correspond vraiment. */
  async function match(user: User, piId: string) {
    const remote = await pi.get(piId);
    const ref = Number(remote.metadata?.ref);
    const [local] = Number.isInteger(ref) ? await db.q('select * from payments where id=$1', [ref]) : [];
    if (!local || local.user_id !== user.id || remote.user_uid !== user.pi_uid) fail(403, 'Paiement étranger à ce compte');
    if (remote.direction !== 'user_to_app' || !same(remote.amount, local.amount)) fail(409, 'Montant ou sens du paiement incorrect');
    if (local.pi_payment_id && local.pi_payment_id !== piId) fail(409, 'Cette commande a déjà un autre paiement');
    return { local, remote };
  }

  async function approve(user: User, piId: string) {
    const { local, remote } = await match(user, piId);
    if (local.status === 'completed') return { status: 'completed' };
    if (local.status === 'cancelled' || remote.status.cancelled) fail(409, 'Paiement annulé, recommencez la commande');
    // On lie l'identifiant avant d'approuver : un second paiement Pi ne peut plus s'y rattacher.
    const bound = await db.q(`update payments set pi_payment_id=$2 where id=$1 and status in ('created','approved')
       and (pi_payment_id is null or pi_payment_id=$2) returning id`, [local.id, piId]);
    if (!bound.length) fail(409, 'Paiement indisponible');
    if (!remote.status.developer_approved) await pi.approve(piId);
    await db.tx(async q => {
      await q(`update payments set status='approved' where id=$1 and status='created'`, [local.id]);
      await event(q, local.id, 'approved', { piId });
    });
    return { status: 'approved' };
  }

  const done = (r: PiPayment, txid: string) =>
    r.status.developer_completed && r.status.transaction_verified && r.transaction?.txid === txid;

  async function complete(user: User, piId: string, txid: string) {
    const { local, remote } = await match(user, piId);
    if (local.status === 'completed') {
      if (local.txid !== txid) fail(409, 'TXID différent du paiement enregistré');
      return { status: 'completed' };
    }
    let final = remote;
    if (!done(final, txid)) {
      try { final = await pi.complete(piId, txid); }
      catch (e) { final = await pi.get(piId); if (!done(final, txid)) throw e; }
    }
    if (!done(final, txid)) fail(409, "La transaction n'est pas encore vérifiée par Pi");
    return db.tx(async q => {
      const [p] = await q('select * from payments where id=$1 for update', [local.id]);
      if (p.status === 'completed') return { status: 'completed' };
      if (p.status === 'needs_review') return { status: 'needs_review' };
      if (p.status === 'cancelled') {
        // L'argent est arrivé sur une commande annulée : jamais « payée », un administrateur tranche.
        await q(`update payments set status='needs_review', txid=$2, payer_address=$3 where id=$1`, [p.id, txid, final.from_address]);
        await event(q, p.id, 'needs_review', { txid });
        return { status: 'needs_review' };
      }
      await q(`update payments set status='completed', txid=$2, pi_payment_id=$3, payer_address=$4, completed_at=now() where id=$1`,
        [p.id, txid, piId, final.from_address]);
      await event(q, p.id, 'completed', { txid });
      await settle(q, p);
      await audit(q, user.id, 'payment.completed', `payment:${p.id}`, { amount: p.amount, txid });
      return { status: 'completed' };
    });
  }

  const body = z.object({ paymentId: z.string().min(1).max(100), txid: z.string().min(1).max(100).optional() });

  app.post('/api/payments/approve', async req => approve(await g.user(req), parse(body, req.body).paymentId));
  app.post('/api/payments/complete', async req => {
    const b = parse(body.required(), req.body);
    return complete(await g.user(req), b.paymentId, b.txid);
  });
  /** Paiement resté en suspens, signalé par le SDK à la connexion, ou annulation par l'acheteur. */
  app.post('/api/payments/resolve', async req => {
    const user = await g.user(req);
    const { paymentId } = parse(body, req.body);
    const { local, remote } = await match(user, paymentId);
    if (remote.transaction?.txid) return complete(user, paymentId, remote.transaction.txid);
    if (local.status === 'completed') return { status: 'completed' };
    if (!remote.status.cancelled && !remote.status.user_cancelled) await pi.cancel(paymentId);
    await db.tx(q => releasePayment(q, local.id));
    return { status: 'cancelled' };
  });
  /** Abandon avant que Pi n'ait créé un paiement. */
  app.post('/api/payments/abandon', async req => {
    const user = await g.user(req);
    const { ref } = parse(z.object({ ref: z.number().int() }), req.body);
    await db.tx(async q => {
      const [p] = await q('select id from payments where id=$1 and user_id=$2 and pi_payment_id is null for update', [ref, user.id]);
      if (p) await releasePayment(q, p.id);
    });
    return { ok: true };
  });
  app.get('/api/payments', async req => db.q(
    `select id,purpose,amount,status,txid,order_id,created_at from payments where user_id=$1 order by id desc limit 100`,
    [(await g.user(req)).id]));
}
