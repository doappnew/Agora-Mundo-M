import type { Q } from './db.ts';
import { notify } from './http.ts';

/** Livraison confirmée : le net du marchand passe de « en attente » à « disponible ». */
export async function releaseFunds(q: Q, sub: { id: number; store_id: number }) {
  await q(`update sub_orders set status='delivered', delivered_at=now() where id=$1`, [sub.id]);
  const [{ net, minus }] = await q(`select (items_total+shipping_fee-commission) net, -(items_total+shipping_fee-commission) minus from sub_orders where id=$1`, [sub.id]);
  for (const [account, value] of [['merchant_pending', minus], ['merchant_available', net]])
    await q(`insert into ledger_entries(account,store_id,kind,amount,sub_order_id) values($1,$2,'release',$3,$4)`, [account, sub.store_id, value, sub.id]);
  const [s] = await q('select owner_id from stores where id=$1', [sub.store_id]);
  await notify(q, s.owner_id, 'funds_available', { subOrder: sub.id, amount: net });
}

export const balances = async (q: Q, storeId: number) => (await q(`select
  coalesce(sum(amount) filter (where account='merchant_pending'),0) pending,
  coalesce(sum(amount) filter (where account='merchant_available'),0) available,
  coalesce(sum(amount) filter (where kind='sale'),0) gross,
  -coalesce(sum(amount) filter (where kind='commission' and account<>'platform'),0) commissions,
  -coalesce(sum(amount) filter (where kind='payout'),0) paid_out
  from ledger_entries where store_id=$1`, [storeId]))[0];
