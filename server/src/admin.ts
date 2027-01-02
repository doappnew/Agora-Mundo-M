import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { amount, audit, fail, guards, id, notify, parse, type Ctx } from './http.ts';
import { balances, releaseFunds } from './finance.ts';
import { reindex } from './merchant.ts';
import { identityComplete } from './identity.ts';
import { openDispute, UNSIGNED } from './rules.ts';

export function adminRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, pi, config } = ctx;
  const g = guards(ctx);
  type P = { Params: { id: string } };

  app.get('/api/admin/dashboard', async req => {
    await g.role(req, 'moderator', 'finance');
    const [row] = await db.q(`select
      (select count(*)::int from users) users,
      (select count(*)::int from users u where not exists(select 1 from stores s where s.owner_id=u.id)) customers,
      (select count(*)::int from user_roles where role='merchant') merchants,
      (select count(*)::int from stores where status='active') active_stores,
      (select count(*)::int from stores where status='suspended') suspended_stores,
      (select count(*)::int from stores where verification='unverified' and review_note is null) pending_stores,
      (select count(*)::int from stores where created_at>now()-interval '30 days') new_stores,
      (select count(*)::int from products where status<>'archived') products,
      (select count(*)::int from orders where status='paid') orders,
      (select coalesce(sum(total),0) from orders where status='paid') volume,
      (select coalesce(sum(amount),0) from ledger_entries where account='platform' and kind in ('commission','adjustment')) commissions,
      (select coalesce(sum(amount),0) from ledger_entries where account='platform' and kind='subscription') subscriptions,
      (select coalesce(sum(amount),0) from ledger_entries where account='merchant_pending') due_pending,
      (select coalesce(sum(amount),0) from ledger_entries where account='merchant_available') due_available,
      (select coalesce(sum(amount),0) from payouts) paid_out,
      (select count(*)::int from payments where status in ('created','approved')) pending_payments,
      (select count(*)::int from payments where status='cancelled') failed_payments,
      (select count(*)::int from payments where status='needs_review') review_payments`);
    return row;
  });

  // Inscrits qui n'ont pas encore envoyé le formulaire de leur boutique.
  app.get('/api/admin/stores-incomplete', async req => {
    await g.role(req, 'moderator', 'finance');
    return db.q(`select distinct u.id, u.username, s.starts_at,
      (select max(created_at) from notifications where user_id=u.id and kind='store_reminder') reminded_at
      from subscriptions s join users u on u.id=s.user_id
      where not exists(select 1 from stores st where st.owner_id=u.id) order by s.starts_at desc limit 100`);
  });

  app.post<P>('/api/admin/stores-incomplete/:id/remind', async req => {
    const u = await g.role(req, 'moderator');
    const userId = id(req.params.id);
    await db.tx(async q => {
      const [waiting] = await q(`select 1 from subscriptions s where s.user_id=$1
        and not exists(select 1 from stores where owner_id=$1)`, [userId]);
      if (!waiting) fail(404, 'Cette personne n’a plus de demande à envoyer');
      const [recent] = await q(`select 1 from notifications where user_id=$1 and kind='store_reminder' and created_at > now() - interval '1 day'`, [userId]);
      if (recent) fail(409, 'Rappel déjà envoyé depuis moins de 24 heures');
      await notify(q, userId, 'store_reminder');
      await audit(q, u.id, 'store.reminded', `user:${userId}`);
    });
    return { ok: true };
  });

  app.get('/api/admin/stores', async req => {
    await g.role(req, 'moderator', 'finance');
    const { q = '' } = parse(z.object({ q: z.string().max(60).optional() }), req.query);
    // Tout le formulaire d'inscription est renvoyé ; les boutiques à examiner viennent en premier.
    return db.q(`select s.id,s.slug,s.name,s.country,s.city,s.address,s.contact,s.description,s.about,s.logo_url,s.wallet_address,
      s.shipping_fee,s.delivery_zones,s.status,s.verification,s.review_note,u.username owner,s.owner_id,(select full_name from seller_identity where user_id=s.owner_id) full_name,(select pi_username from seller_identity where user_id=s.owner_id) pi_username,
      (select coalesce(json_agg(kind),'[]') from identity_files where user_id=s.owner_id) identity,
      (select count(*)::int from products where store_id=s.id and status='published') products,
      s.charter_accepted_at,
      (select count(*)::int from reports r join sub_orders so on so.id=r.sub_order_id where so.store_id=s.id and r.kind='dispute' and r.reason<>'${UNSIGNED}') disputes,
      (select count(*)::int from reports r join sub_orders so on so.id=r.sub_order_id where so.store_id=s.id and r.reason like 'Non expédié%') late,
      (select count(*)::int from sub_orders where store_id=s.id and status='refunded') refunds,
      (select count(*)::int from sub_orders where store_id=s.id and status='delivered') delivered,
      (select round(avg(v.rating),1) from reviews v join products p on p.id=v.product_id where p.store_id=s.id) rating
      from stores s join users u on u.id=s.owner_id where s.name ilike '%'||$1||'%' or u.username ilike '%'||$1||'%'
      order by (s.verification='unverified' and s.review_note is null) desc, s.id desc limit 200`, [q]);
  });
  app.post<P>('/api/admin/stores/:id', async req => {
    const u = await g.role(req, 'moderator');
    const b = parse(z.object({ status: z.enum(['active', 'suspended']).optional(), verification: z.enum(['verified', 'unverified']).optional(), note: z.string().trim().min(3).max(300).optional() }), req.body);
    await db.tx(async q => {
      const [owner] = await q('select owner_id from stores where id=$1', [id(req.params.id)]);
      if (b.verification === 'verified' && owner && !(await identityComplete(q, owner.owner_id))) fail(409, 'Dossier incomplet : demandez au vendeur de l’envoyer avant de valider');
      const [s] = await q('update stores set status=coalesce($2,status), verification=coalesce($3,verification) where id=$1 returning owner_id', [id(req.params.id), b.status ?? null, b.verification ?? null]);
      if (!s) fail(404, 'Boutique introuvable');
      if (b.verification) await q('update stores set review_note=$2 where id=$1', [id(req.params.id), b.verification === 'verified' ? null : b.note ?? null]);
      await audit(q, u.id, 'store.moderated', `store:${req.params.id}`, b);
      await notify(q, s.owner_id, b.verification === 'verified' ? 'store_approved' : 'store_moderated', b);
    });
    return { ok: true };
  });

  app.get('/api/admin/products', async req => {
    await g.role(req, 'moderator');
    const { q = '' } = parse(z.object({ q: z.string().max(60).optional() }), req.query);
    return db.q(`select p.id,p.title,p.status,s.name store from products p join stores s on s.id=p.store_id
      where p.title ilike '%'||$1||'%' order by p.id desc limit 100`, [q]);
  });
  app.post<P>('/api/admin/products/:id', async req => {
    const u = await g.role(req, 'moderator');
    const { blocked } = parse(z.object({ blocked: z.boolean() }), req.body);
    await db.q(`update products set status=$2 where id=$1`, [id(req.params.id), blocked ? 'blocked' : 'draft']);
    await audit(db.q, u.id, blocked ? 'product.blocked' : 'product.unblocked', `product:${req.params.id}`);
    return { ok: true };
  });

  const categoryBody = z.object({
    name_fr: z.string().min(2).max(60), name_en: z.string().min(2).max(60), slug: z.string().regex(/^[a-z0-9-]{2,50}$/),
    description: z.string().max(500).default(''), icon: z.string().max(8).default('🛍️'), parent_id: z.number().int().nullable().default(null),
    position: z.number().int().default(0), active: z.boolean().default(true),
  });
  app.get('/api/admin/categories', async req => { await g.role(req, 'moderator'); return db.q('select * from categories order by position,id'); });
  async function saveCategory(req: any, categoryId?: number) {
    const u = await g.role(req);
    const b = parse(categoryBody, req.body);
    if (b.parent_id && (b.parent_id === categoryId || !(await db.q('select 1 from categories where id=$1 and parent_id is null', [b.parent_id])).length))
      fail(400, 'La catégorie parente doit être une catégorie principale');
    const values = [b.name_fr, b.name_en, b.slug, b.description, b.icon, b.parent_id, b.position, b.active];
    const cols = 'name_fr,name_en,slug,description,icon,parent_id,position,active';
    try {
      const [c] = categoryId
        ? await db.q(`update categories set (${cols})=($2,$3,$4,$5,$6,$7,$8,$9) where id=$1 returning id`, [categoryId, ...values])
        : await db.q(`insert into categories(${cols}) values($1,$2,$3,$4,$5,$6,$7,$8) returning id`, values);
      if (!c) fail(404, 'Catégorie introuvable');
      await reindex(db.q, 'c.id', c.id);
      await audit(db.q, u.id, 'category.saved', `category:${c.id}`, b);
      return c;
    } catch (e: any) { if (e.code === '23505') fail(409, 'Identifiant déjà utilisé'); throw e; }
  }
  app.post('/api/admin/categories', async req => saveCategory(req));
  app.put<P>('/api/admin/categories/:id', async req => saveCategory(req, id(req.params.id)));
  app.delete<P>('/api/admin/categories/:id', async req => {
    const u = await g.role(req);
    try { await db.q('delete from categories where id=$1', [id(req.params.id)]); }
    catch (e: any) { if (e.code === '23503') fail(409, 'Catégorie utilisée : désactivez-la'); throw e; }
    await audit(db.q, u.id, 'category.deleted', `category:${req.params.id}`);
    return { ok: true };
  });

  const planBody = z.object({
    code: z.string().regex(/^[a-z0-9_-]{2,20}$/), name: z.string().min(2).max(40), price_monthly: amount, price_yearly: amount,
    max_products: z.number().int().positive().nullable(), features: z.array(z.string().max(80)).max(12).default([]),
    promotions: z.boolean().default(false), rank: z.number().int().default(0), active: z.boolean().default(true),
  });
  app.get('/api/admin/plans', async req => { await g.role(req, 'finance'); return db.q('select * from subscription_plans order by rank,id'); });
  async function savePlan(req: any, planId?: number) {
    const u = await g.role(req);
    const b = parse(planBody, req.body);
    const values = [b.code, b.name, b.price_monthly, b.price_yearly, b.max_products, JSON.stringify(b.features), b.promotions, b.rank, b.active];
    const cols = 'code,name,price_monthly,price_yearly,max_products,features,promotions,rank,active';
    const [p] = planId
      ? await db.q(`update subscription_plans set (${cols})=($2,$3,$4,$5,$6,$7,$8,$9,$10) where id=$1 returning id`, [planId, ...values])
      : await db.q(`insert into subscription_plans(${cols}) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`, values);
    if (!p) fail(404, 'Formule introuvable');
    await audit(db.q, u.id, 'plan.saved', `plan:${p.id}`, b);
    return p;
  }
  app.post('/api/admin/plans', async req => savePlan(req));
  app.put<P>('/api/admin/plans/:id', async req => savePlan(req, id(req.params.id)));
  app.get('/api/admin/subscriptions', async req => {
    await g.role(req, 'finance');
    return db.q(`select s.id,u.username,p.name plan,s.period,s.starts_at,s.ends_at,s.suspended from subscriptions s
      join users u on u.id=s.user_id join subscription_plans p on p.id=s.plan_id order by s.ends_at desc limit 300`);
  });
  app.post<P>('/api/admin/subscriptions/:id', async req => {
    const u = await g.role(req, 'finance');
    const { suspended } = parse(z.object({ suspended: z.boolean() }), req.body);
    await db.q('update subscriptions set suspended=$2 where id=$1', [id(req.params.id), suspended]);
    await audit(db.q, u.id, 'subscription.suspension', `subscription:${req.params.id}`, { suspended });
    return { ok: true };
  });

  app.get('/api/admin/commission-rules', async req => {
    await g.role(req, 'finance');
    return db.q(`select r.id,r.rate,r.category_id,r.store_id,c.name_fr category,s.name store from commission_rules r
      left join categories c on c.id=r.category_id left join stores s on s.id=r.store_id order by r.id`);
  });
  app.put('/api/admin/commission-rules', async req => {
    const u = await g.role(req, 'finance');
    const b = parse(z.object({ rate: z.number().min(0).max(50), categoryId: z.number().int().nullable().default(null), storeId: z.number().int().nullable().default(null) }), req.body);
    if (b.categoryId && b.storeId) fail(400, 'Choisissez une catégorie ou une boutique');
    await db.tx(async q => {
      await q('delete from commission_rules where category_id is not distinct from $1 and store_id is not distinct from $2', [b.categoryId, b.storeId]);
      await q('insert into commission_rules(rate,category_id,store_id) values($1,$2,$3)', [b.rate, b.categoryId, b.storeId]);
      await audit(q, u.id, 'commission.rule', 'commission', b);
    });
    return { ok: true };
  });
  app.get('/api/admin/commissions', async (req, reply) => {
    await g.role(req, 'finance');
    const f = parse(z.object({ from: z.iso.date().optional(), to: z.iso.date().optional(), format: z.enum(['json', 'csv']).default('json') }), req.query);
    const rows = await db.q(`select s.name store,c.name_fr category,sum(i.unit_price*i.quantity) sales,sum(i.commission) commission
      from order_items i join sub_orders so on so.id=i.sub_order_id join orders o on o.id=so.order_id join stores s on s.id=so.store_id
      join products p on p.id=i.product_id join categories c on c.id=p.category_id
      where o.status='paid' and so.status<>'refunded' and ($1::date is null or o.paid_at>=$1) and ($2::date is null or o.paid_at<$2::date+1)
      group by 1,2 order by commission desc`, [f.from ?? null, f.to ?? null]);
    if (f.format !== 'csv') return rows;
    // Neutralise les formules qu'un tableur exécuterait.
    const cell = (v: unknown) => `"${String(v).replace(/^[=+\-@]/, "'$&").replaceAll('"', '""')}"`;
    return reply.type('text/csv').send(['boutique,categorie,ventes,commission', ...rows.map(r => Object.values(r).map(cell).join(','))].join('\n'));
  });

  app.get('/api/admin/payouts', async req => {
    await g.role(req, 'finance');
    const stores = await db.q(`select s.id,s.name,s.wallet_address,sum(l.amount) available from stores s
      join ledger_entries l on l.store_id=s.id and l.account='merchant_available' group by s.id having sum(l.amount)>0 order by 4 desc`);
    const history = await db.q('select p.*,s.name store from payouts p join stores s on s.id=p.store_id order by p.id desc limit 200');
    return { appWallet: config.APP_WALLET_ADDRESS, due: stores, history };
  });
  /** L'administrateur a payé depuis le portefeuille : on n'enregistre que ce que la blockchain prouve. */
  app.post('/api/admin/payouts', async req => {
    const u = await g.role(req, 'finance');
    const b = parse(z.object({ storeId: z.number().int(), amount, txid: z.string().regex(/^[0-9a-f]{64}$/i, 'TXID invalide').transform(s => s.toLowerCase()) }), req.body);
    if (!config.APP_WALLET_ADDRESS) fail(503, "APP_WALLET_ADDRESS n'est pas configurée");
    const [s] = await db.q('select * from stores where id=$1', [b.storeId]);
    if (!s?.wallet_address) fail(409, "Cette boutique n'a pas renseigné son portefeuille");
    if (!(await pi.verifyTransfer(b.txid, config.APP_WALLET_ADDRESS, s.wallet_address, String(b.amount))))
      fail(422, 'La blockchain ne confirme pas ce transfert (destinataire, montant ou réseau)');
    await db.tx(async q => {
      await q('select 1 from stores where id=$1 for update', [s.id]);
      if (Number((await balances(q, s.id)).available) < b.amount - 5e-8) fail(409, 'Solde disponible insuffisant');
      if ((await q('select 1 from sub_orders where refund_txid=$1', [b.txid])).length) fail(409, 'Transaction déjà utilisée');
      const [p] = await q(`insert into payouts(store_id,amount,txid,wallet_address,admin_id) values($1,$2,$3,$4,$5) on conflict(txid) do nothing returning id`,
        [s.id, b.amount, b.txid, s.wallet_address, u.id]);
      if (!p) fail(409, 'Transaction déjà utilisée');
      await q(`insert into ledger_entries(account,store_id,kind,amount,payout_id) values('merchant_available',$1,'payout',-$2::numeric,$3)`, [s.id, b.amount, p.id]);
      await audit(q, u.id, 'payout.recorded', `store:${s.id}`, b);
      await notify(q, s.owner_id, 'payout', { amount: b.amount, txid: b.txid });
    });
    return { ok: true };
  });

  // Colis partis dont l'accusé n'est pas signé : l'argent est bloqué.
  app.get('/api/admin/receipts', async req => {
    await g.role(req, 'moderator', 'finance');
    return db.q(`select so.id,so.status,so.status_at,so.tracking,so.shipping_proof,so.receipt_escalated_at is not null late,so.items_total+so.shipping_fee total,
      bu.username buyer,o.address->>'phone' phone,st.name store from sub_orders so join orders o on o.id=so.order_id join users bu on bu.id=o.buyer_id join stores st on st.id=so.store_id
      where so.status in ('shipped','out_for_delivery') order by so.status_at limit 200`);
  });
  app.post<P>('/api/admin/receipts/:id/open', async req => {
    const u = await g.role(req, 'moderator', 'finance');
    await db.tx(async q => {
      const [s] = await q(`select so.id,so.store_id,o.buyer_id from sub_orders so join orders o on o.id=so.order_id where so.id=$1 and so.status in ('shipped','out_for_delivery') and so.receipt_escalated_at is not null for update of so`, [id(req.params.id)]);
      if (!s) fail(409, 'Le délai n’est pas encore passé, ou le client a déjà signé');
      await openDispute(q, s as any, s.buyer_id, UNSIGNED);
      await notify(q, s.buyer_id, 'dispute', { subOrder: s.id });
      await audit(q, u.id, 'order.unsigned_opened', `sub_order:${s.id}`);
    });
    return { ok: true };
  });

  app.get('/api/admin/reports', async req => {
    await g.role(req, 'moderator', 'finance');
    return db.q(`select r.*,u.username,p.title product,so.items_total+so.shipping_fee total,so.status sub_status,r.sub_order_id,bu.username buyer,st.name store_name from reports r join users u on u.id=r.user_id
      left join products p on p.id=r.product_id left join sub_orders so on so.id=r.sub_order_id
      left join orders o on o.id=so.order_id left join users bu on bu.id=o.buyer_id left join stores st on st.id=so.store_id order by (r.status='open') desc, r.id desc limit 200`);
  });
  app.post<P>('/api/admin/reports/:id', async req => {
    const u = await g.role(req, 'moderator', 'finance');
    const b = parse(z.object({ outcome: z.enum(['resolved', 'rejected', 'delivered', 'refunded']), note: z.string().min(3).max(500), txid: z.string().regex(/^[0-9a-f]{64}$/i).optional() }), req.body);
    const rid = id(req.params.id);
    const [r] = await db.q(`select r.*,so.store_id,so.status sub_status,so.items_total+so.shipping_fee total,pay.payer_address
      from reports r left join sub_orders so on so.id=r.sub_order_id
      left join payments pay on pay.order_id=so.order_id and pay.status='completed' where r.id=$1`, [rid]);
    if (!r || r.status !== 'open') fail(404, 'Dossier introuvable ou déjà clos');
    const money = b.outcome === 'refunded' || b.outcome === 'delivered';
    if (money && (!u.roles.some(x => x === 'finance' || x === 'super_admin') || r.sub_status !== 'disputed')) fail(403, 'Réservé au service financier sur un litige de commande');
    const txid = b.txid?.toLowerCase();
    if (b.outcome === 'refunded') {
      if (!txid || !config.APP_WALLET_ADDRESS || !(await pi.verifyTransfer(txid, config.APP_WALLET_ADDRESS, r.payer_address, String(r.total))))
        fail(422, "La blockchain ne confirme pas le remboursement de ce montant à l'acheteur");
    } else if (r.kind === 'dispute' && !money) fail(400, 'Un litige se clôt par « livrée » ou « remboursée »');
    await db.tx(async q => {
      const [locked] = await q(`select id from reports where id=$1 and status='open' for update`, [rid]);
      if (!locked) fail(409, 'Dossier déjà clos');
      if (money) {
        // Relu sous verrou : la commande a pu changer depuis l'affichage du dossier.
        const [s] = await q('select so.status,so.tracking,so.shipping_proof,st.owner_id from sub_orders so join stores st on st.id=so.store_id where so.id=$1 for update of so', [r.sub_order_id]);
        if (r.kind !== 'dispute' || s?.status !== 'disputed') fail(409, 'Cette commande n’est plus en litige');
        if (b.outcome === 'delivered') {
          if (!s.tracking && !s.shipping_proof) fail(409, 'Commande jamais expédiée : seul le remboursement est possible');
          if (Number(s.owner_id) === Number(u.id) && !u.roles.includes('super_admin')) fail(403, 'Vous ne pouvez pas décider pour votre propre boutique');
          await q('update sub_orders set released_by=$2 where id=$1', [r.sub_order_id, u.id]);
          await releaseFunds(q, { id: r.sub_order_id, store_id: r.store_id });
        }
      }
      if (b.outcome === 'refunded') {
        if ((await q('select 1 from payouts where txid=$1', [txid])).length) fail(409, 'Transaction déjà utilisée');
        await q(`update sub_orders set status='refunded', refund_txid=$2 where id=$1`, [r.sub_order_id, txid]);
        // Contre-passation : la vente et sa commission sont annulées, sans effacer l'historique.
        const [x] = await q('select -(items_total+shipping_fee-commission) net, -commission fee from sub_orders where id=$1', [r.sub_order_id]);
        await q(`insert into ledger_entries(account,store_id,kind,amount,sub_order_id,note) values('merchant_pending',$1,'adjustment',$2,$3,$4)`, [r.store_id, x.net, r.sub_order_id, b.note]);
        await q(`insert into ledger_entries(account,store_id,kind,amount,sub_order_id,note) values('platform',$1,'adjustment',$2,$3,$4)`, [r.store_id, x.fee, r.sub_order_id, b.note]);
      }
      await q('update reports set status=$2,resolution=$3 where id=$1', [rid, b.outcome === 'rejected' ? 'rejected' : 'resolved', b.note]);
      await audit(q, u.id, 'report.closed', `report:${rid}`, { ...b });
      await notify(q, r.user_id, 'report_closed', { outcome: b.outcome });
    });
    return { ok: true };
  });

  app.get('/api/admin/users', async req => {
    await g.role(req, 'moderator');
    const { q = '' } = parse(z.object({ q: z.string().max(60).optional() }), req.query);
    return db.q(`select u.id,u.username,u.blocked,u.created_at,array(select role from user_roles r where r.user_id=u.id) roles
      from users u where username ilike '%'||$1||'%' order by id desc limit 200`, [q]);
  });
  app.post<P>('/api/admin/users/:id', async req => {
    const u = await g.role(req);
    const b = parse(z.object({ blocked: z.boolean().optional(), role: z.enum(['moderator', 'finance', 'super_admin']).optional(), grant: z.boolean().optional() }), req.body);
    const target = id(req.params.id);
    if (target === u.id) fail(409, 'Impossible de modifier vos propres droits');
    if (b.blocked !== undefined) await db.q('update users set blocked=$2 where id=$1', [target, b.blocked]);
    if (b.role) await db.q(b.grant ? 'insert into user_roles values($1,$2) on conflict do nothing' : 'delete from user_roles where user_id=$1 and role=$2', [target, b.role]);
    await audit(db.q, u.id, 'user.updated', `user:${target}`, b);
    return { ok: true };
  });
  app.get('/api/admin/payments', async req => {
    await g.role(req, 'finance');
    return db.q(`select p.id,u.username,p.purpose,p.amount,p.status,p.txid,p.created_at from payments p join users u on u.id=p.user_id order by (p.status='needs_review') desc,p.id desc limit 300`);
  });
  app.get('/api/admin/audit', async req => {
    await g.role(req);
    return db.q('select a.id,u.username actor,a.action,a.target,a.detail,a.at from audit_logs a left join users u on u.id=a.actor_id order by a.id desc limit 300');
  });
}
