import type { Q } from './db.ts';

/** Simple repère de confiance, sans limite de ventes : un vendeur progresse avec des livraisons signées par des clients différents et de bonnes notes. */
export const LEVELS = {
  confirmed: { clients: 5, rating: 3.5 },
  expert: { clients: 20, rating: 4 },
} as const;
export interface SellerLevel { level: 'new' | keyof typeof LEVELS; clients: number; rating: number | null; ratings: number; open: number }

export async function sellerLevel(q: Q, storeId: number): Promise<SellerLevel> {
  // Plusieurs commandes du même client ne comptent qu'une fois : sinon un complice suffirait.
  const [r] = await q(`select
    (select count(distinct o.buyer_id)::int from sub_orders so join orders o on o.id=so.order_id where so.store_id=$1 and so.receipt_signed_at is not null) clients,
    (select count(*)::int from sub_orders where store_id=$1 and status not in ('delivered','cancelled','refunded')) open,
    (select count(*)::int from reviews r join products p on p.id=r.product_id where p.store_id=$1) ratings,
    (select round(avg(r.rating),2) from reviews r join products p on p.id=r.product_id where p.store_id=$1) rating`, [storeId]);
  const clients = r!.clients as number, rating = r!.rating === null ? null : Number(r!.rating);
  const level = clients >= LEVELS.expert.clients && rating !== null && rating >= LEVELS.expert.rating ? 'expert'
    : clients >= LEVELS.confirmed.clients && (rating === null || rating >= LEVELS.confirmed.rating) ? 'confirmed' : 'new';
  return { level, clients, rating, ratings: r!.ratings, open: r!.open };
}
