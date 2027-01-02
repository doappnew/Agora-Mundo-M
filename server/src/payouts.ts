/** Confirmation automatique des livraisons et reversement automatique des marchands.
 *  Règle : le montant est réservé avant tout envoi, et la transaction est enregistrée avant d'être diffusée. */
import { Account, Asset, Keypair, Memo, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import type { Ctx } from './http.ts';
import { balances } from './finance.ts';
import { audit, notify, notifyReviewers } from './http.ts';
import { flagLate } from './rules.ts';

/** Rappel tous les 3 jours ; l'administration est prévenue après 7 jours de livraison ou 21 jours d'expédition. */
export const RECEIPT_DAYS = { reminder: 3, out_for_delivery: 7, shipped: 21 };
const VALIDITY = 180; // secondes
const onMainnet = (ctx: Ctx) => ctx.config.PI_HORIZON_URL.includes('mainnet');

/** Seul l'accusé signé par l'acheteur libère l'argent. Ici on le lui rappelle, puis on prévient l'administration : rien n'est débloqué. */
export const remindReceipts = (ctx: Ctx) => ctx.db.tx(async q => {
  const due = await q(`select so.id,o.buyer_id,s.name store, (so.receipt_escalated_at is null and so.status_at < now() - make_interval(days => case so.status when 'shipped' then $3::int else $2::int end)) escalate
    from sub_orders so join orders o on o.id=so.order_id join stores s on s.id=so.store_id
    where so.status in ('shipped','out_for_delivery')
      and so.status_at < now() - make_interval(days => case so.status when 'shipped' then 7 else 1 end)
      and (so.receipt_reminded_at is null or so.receipt_reminded_at < now() - make_interval(days => $1::int))
    for update of so skip locked limit 100`, [RECEIPT_DAYS.reminder, RECEIPT_DAYS.out_for_delivery, RECEIPT_DAYS.shipped]);
  for (const o of due) {
    await q('update sub_orders set receipt_reminded_at=now(), receipt_escalated_at=case when $2 then now() else receipt_escalated_at end where id=$1', [o.id, o.escalate]);
    await notify(q, o.buyer_id, 'receipt_reminder', { subOrder: o.id });
    if (o.escalate) await notifyReviewers(q, { store: o.store, subOrder: o.id }, 'receipt_missing');
  }
});

/** Aide au réglage : indique sous quels NOMS de variables figurent des clés. Aucune valeur n'est écrite. */
export function describeWalletEnv(env: Record<string, string | undefined>): string {
  const seed = /S[A-Z2-7]{55}/;
  const label = (name: string) => seed.test(name) ? '(une clé a été saisie à la place du nom)' : JSON.stringify(name.slice(0, 40));
  const names = Object.keys(env).filter(n => /wallet|seed/i.test(n) || seed.test(n));
  const holding = Object.entries(env).filter(([, v]) => seed.test(v ?? '')).map(([n]) => n);
  return `Variables de portefeuille : ${names.map(label).join(', ') || 'aucune'} ; clé secrète trouvée dans : ${holding.map(label).join(', ') || 'aucune variable'}`;
}

/** L'adresse publique se déduit de la clé secrète : elle peut être journalisée, la clé jamais.
 *  Si APP_WALLET_ADDRESS est vide, l'adresse déduite est utilisée. */
export function adoptWallet(config: { APP_WALLET_SEED: string; APP_WALLET_ADDRESS: string; APP_OUTGOING_ADDRESS?: string }, log: (m: string) => void) {
  if (!config.APP_WALLET_SEED) return;
  let address: string;
  try { address = Keypair.fromSecret(config.APP_WALLET_SEED).publicKey(); }
  catch { return log('APP_WALLET_SEED : format invalide'); }
  if (!config.APP_OUTGOING_ADDRESS) config.APP_WALLET_ADDRESS ||= address;
  const declared = config.APP_OUTGOING_ADDRESS || config.APP_WALLET_ADDRESS;
  log(`Adresse publique de la clé secrète : ${address}${address === declared ? '' : ' (différente du portefeuille de sortie déclaré)'}`);
}

/** La clé secrète n'est acceptée que si elle correspond au portefeuille déclaré. Elle n'est jamais journalisée. */
export function payoutKey(seed: string, appWallet: string): Keypair | null {
  if (!seed) return null;
  try {
    const key = Keypair.fromSecret(seed);
    if (key.publicKey() === appWallet) return key;
  } catch { /* format invalide */ }
  console.warn('Reversement automatique désactivé : APP_WALLET_SEED ne correspond pas au portefeuille de sortie déclaré');
  return null;
}

async function horizon(ctx: Ctx, path: string, init?: RequestInit) {
  const res = await fetch(`${ctx.config.PI_HORIZON_URL}${path}`, { ...init, signal: AbortSignal.timeout(20_000) });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
}

/** Rend le montant réservé au marchand. */
const abandon = (ctx: Ctx, job: any) => ctx.db.tx(async q => {
  const [j] = await q(`update a2u_payouts set state='cancelled', updated_at=now() where id=$1 and state in ('reserved','submitted') returning *`, [job.id]);
  if (!j) return;
  await q(`insert into ledger_entries(account,store_id,kind,amount,note) values('merchant_available',$1,'payout',$2,$3)`, [j.store_id, j.amount, `annulation a2u:${j.id}`]);
  await audit(q, null, 'payout.auto_cancelled', `store:${j.store_id}`, { job: j.id });
});

async function cancelAtPi(ctx: Ctx, job: any) {
  // Tant que Pi n'a pas annulé, on garde la réservation : un paiement ouvert bloque les suivants.
  if (job.pi_payment_id && !(await ctx.pi.get(job.pi_payment_id)).status.cancelled) await ctx.pi.cancel(job.pi_payment_id);
  await abandon(ctx, job);
}

async function reserve(ctx: Ctx) {
  return ctx.db.tx(async q => {
    const [s] = await q(`select s.id, u.pi_uid from stores s join users u on u.id=s.owner_id
      join ledger_entries l on l.store_id=s.id and l.account='merchant_available'
      where s.status='active' and not u.blocked
        and not exists(select 1 from a2u_payouts a where a.store_id=s.id and a.state='cancelled' and a.updated_at > now() - interval '1 hour')
      group by s.id, u.pi_uid having sum(l.amount) >= 0.01 order by sum(l.amount) desc limit 1`);
    if (!s) return null;
    await q('select 1 from stores where id=$1 for update', [s.id]);
    const { available } = await balances(q, s.id);
    if (Number(available) < 0.01) return null;
    const [job] = await q('insert into a2u_payouts(store_id,amount,pi_uid) values($1,$2,$3) returning *', [s.id, available, s.pi_uid]);
    await q(`insert into ledger_entries(account,store_id,kind,amount,note) values('merchant_available',$1,'payout',-$2::numeric,$3)`, [s.id, available, `a2u:${job.id}`]);
    return job;
  });
}

/** Demande à Pi (ou retrouve) le paiement, puis signe et enregistre la transaction. */
async function prepare(ctx: Ctx, key: Keypair, job: any) {
  const find = async () => (await ctx.pi.incomplete()).find(p => Number((p.metadata as any)?.job) === Number(job.id));
  let payment = job.pi_payment_id ? await ctx.pi.get(job.pi_payment_id) : await find();
  if (!payment) {
    try {
      payment = await ctx.pi.create({ amount: Number(job.amount), memo: `${ctx.config.APP_NAME} - reversement ${job.id}`, metadata: { job: Number(job.id) }, uid: job.pi_uid });
    } catch (e) {
      payment = await find(); // La demande a pu aboutir malgré l'erreur.
      if (!payment) { await abandon(ctx, job); throw e; }
    }
  }
  await ctx.db.q('update a2u_payouts set pi_payment_id=$2 where id=$1', [job.id, payment.identifier]);
  job.pi_payment_id = payment.identifier;
  if (payment.user_uid !== job.pi_uid || Math.abs(payment.amount - Number(job.amount)) > 5e-8 || payment.direction !== 'app_to_user' || payment.status.cancelled)
    return cancelAtPi(ctx, job);
  const account = await horizon(ctx, `/accounts/${key.publicKey()}`);
  const fees = await horizon(ctx, '/fee_stats');
  if (account.status !== 200 || fees.status !== 200) throw new Error('Horizon indisponible');
  const tx = new TransactionBuilder(new Account(key.publicKey(), account.body.sequence), { fee: String(fees.body.last_ledger_base_fee), networkPassphrase: onMainnet(ctx) ? 'Pi Network' : 'Pi Testnet' })
    .addOperation(Operation.payment({ destination: payment.to_address, asset: Asset.native(), amount: Number(job.amount).toFixed(7) }))
    .addMemo(Memo.text(payment.identifier)).setTimeout(VALIDITY).build();
  tx.sign(key);
  const [saved] = await ctx.db.q(`update a2u_payouts set state='submitted', txid=$2, envelope=$3, to_address=$4,
    expires_at=now() + make_interval(secs => $5), updated_at=now() where id=$1 returning *`,
    [job.id, Buffer.from(tx.hash()).toString('hex'), tx.toXDR(), payment.to_address, VALIDITY]);
  return settle(ctx, saved);
}

/** Une transaction enregistrée est soit confirmée, soit rediffusée à l'identique, soit abandonnée après expiration. */
async function settle(ctx: Ctx, job: any) {
  let seen = await horizon(ctx, `/transactions/${job.txid}`);
  if (seen.status === 404) {
    if (Date.now() > new Date(job.expires_at).getTime() + 120_000) return cancelAtPi(ctx, job);
    await horizon(ctx, '/transactions', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ tx: job.envelope }).toString() });
    seen = await horizon(ctx, `/transactions/${job.txid}`);
  }
  if (seen.status !== 200) return; // on réessaiera
  if (!seen.body.successful) return cancelAtPi(ctx, job);
  await ctx.pi.complete(job.pi_payment_id, job.txid);
  await ctx.db.tx(async q => {
    const [j] = await q(`update a2u_payouts set state='done', updated_at=now() where id=$1 and state='submitted' returning *`, [job.id]);
    if (!j) return;
    await q(`insert into payouts(store_id,amount,txid,wallet_address) values($1,$2,$3,$4)`, [j.store_id, j.amount, j.txid, j.to_address]);
    await audit(q, null, 'payout.auto', `store:${j.store_id}`, { job: j.id, txid: j.txid });
    const [s] = await q('select owner_id from stores where id=$1', [j.store_id]);
    await notify(q, s.owner_id, 'payout', { amount: j.amount, txid: j.txid });
  });
}

/** Avance d'un reversement. Un verrou en base empêche deux exécutions simultanées. */
export async function runPayouts(ctx: Ctx) {
  // Sur Mainnet, le portefeuille de sortie doit être déclaré explicitement ; sinon l'administration verse.
  const { APP_WALLET_SEED, APP_OUTGOING_ADDRESS, APP_WALLET_ADDRESS } = ctx.config;
  if (onMainnet(ctx) && !APP_OUTGOING_ADDRESS) return;
  const key = payoutKey(APP_WALLET_SEED, APP_OUTGOING_ADDRESS || APP_WALLET_ADDRESS);
  if (!key) return;
  await ctx.db.tx(async q => {
    const [{ locked }] = await q('select pg_try_advisory_xact_lock(727001) locked');
    if (!locked) return;
    const [current] = await ctx.db.q(`select * from a2u_payouts where state in ('reserved','submitted')`);
    const job = current ?? await reserve(ctx);
    if (!job) return;
    if (job.state === 'submitted') await settle(ctx, job);
    else await prepare(ctx, key, job);
  });
}

/** Passe régulière tant que le serveur est éveillé. */
export function startJobs(ctx: Ctx, log: (e: unknown) => void) {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await ctx.db.tx(flagLate); await remindReceipts(ctx); await runPayouts(ctx); } catch (e) { log(e); }
    busy = false;
  };
  setInterval(tick, 30_000).unref();
  void tick();
}
