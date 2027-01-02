import { notify, notifyReviewers, audit } from './http.ts';
import type { Q } from './db.ts';

export const CHARTER_VERSION = 2;
export const SHIP_DAYS = 7;
export const ALERT_DISPUTES = 3;
/** Dossier ouvert par l'administration faute d'accusé : il ne compte pas contre le vendeur. */
export const UNSIGNED = 'Accusé de réception non signé par le client';

/** Ouvre un litige : le paiement du marchand reste bloqué jusqu'à la décision de l'administration. */
export async function openDispute(q: Q, sub: { id: number; store_id: number }, reporterId: number, reason: string) {
  await q(`update sub_orders set status='disputed' where id=$1`, [sub.id]);
  const [report] = await q(`insert into reports(user_id,sub_order_id,kind,reason) values($1,$2,'dispute',$3) returning id`, [reporterId, sub.id, reason]);
  const [store] = await q('select name,owner_id from stores where id=$1', [sub.store_id]);
  await notify(q, store.owner_id, 'dispute', { subOrder: sub.id });
  const [{ n }] = await q(`select count(*)::int n from reports r join sub_orders so on so.id=r.sub_order_id where so.store_id=$1 and r.kind='dispute' and r.reason<>$2`, [sub.store_id, UNSIGNED]);
  if (n >= ALERT_DISPUTES) await notifyReviewers(q, { store: store.name, disputes: n }, 'seller_alert');
  return report.id as number;
}

/** Une commande payée et non expédiée dans le délai passe en litige, à rembourser. */
export async function flagLate(q: Q) {
  const late = await q(`select so.id,so.store_id,o.buyer_id from sub_orders so join orders o on o.id=so.order_id
    where so.status in ('paid','preparing') and o.paid_at < now() - make_interval(days => $1) for update of so skip locked limit 100`, [SHIP_DAYS]);
  for (const s of late) {
    await openDispute(q, s as any, s.buyer_id, `Non expédié dans le délai de ${SHIP_DAYS} jours`);
    await notify(q, s.buyer_id, 'order_status', { subOrder: s.id, status: 'disputed' });
    await audit(q, null, 'order.late', `sub_order:${s.id}`);
  }
}
