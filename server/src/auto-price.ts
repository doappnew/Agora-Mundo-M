import type { Db, Q } from './db.ts';
import { notify } from './http.ts';
import type { PiRate } from './rate.ts';

/** En dessous, le prix ne bouge pas : il ne doit pas changer sans arrêt sous les yeux du client. */
export const STEP = 0.02;
/** Au-delà, le prix est gelé jusqu'à la décision du vendeur : la source peut se tromper. */
export const HOLD = 0.3;
const EDGE = 1e-9;
export const CURRENCIES = ['xof', 'usd', 'eur'] as const;
export type Currency = (typeof CURRENCIES)[number];

const round = (v: number, digits: number) => Number(v.toFixed(digits));
/** Prix en Pi d'un montant en devise. Même arrondi que dans le formulaire du vendeur. */
export const toPi = (fiat: number, rate: number) => { const v = fiat / rate; return Math.max(1e-7, round(v, v >= 1 ? 2 : v >= 0.01 ? 4 : 7)); };
export function piPrices(fiat: number, promo: number | null, rate: number) {
  let price = toPi(fiat, rate), promoPrice = promo ? toPi(promo, rate) : null;
  // L'arrondi ne doit pas effacer la promotion.
  if (promoPrice && promoPrice >= price) { price = round(fiat / rate, 7); promoPrice = round(promo! / rate, 7); }
  return { price, promo_price: promoPrice && promoPrice < price ? promoPrice : null };
}

async function apply(q: Q, p: any, rate: number) {
  const n = piPrices(Number(p.fiat_price), p.fiat_promo && Number(p.fiat_promo), rate);
  await q('update products set price=$2,promo_price=$3,auto_rate=$4,auto_held=false where id=$1', [p.id, n.price, n.promo_price, rate]);
}
const SELECT = `select p.id,p.fiat_currency,p.fiat_price,p.fiat_promo,p.auto_rate,p.auto_held,p.status,s.owner_id from products p join stores s on s.id=p.store_id
  where p.auto_price and p.status<>'archived'`;

/** Fait suivre le cours aux prix automatiques. Les commandes déjà passées gardent leur montant. */
export async function reprice(db: Db, rate: PiRate) {
  return db.tx(async q => {
    const held = new Set<number>();
    let changed = 0;
    for (const p of await q(`${SELECT} order by p.id for update of p`)) {
      const now = rate[p.fiat_currency as Currency];
      if (!now) continue;
      const move = Math.abs(now / Number(p.auto_rate) - 1);
      if (move > HOLD + EDGE) {
        if (p.auto_held) continue;
        await q('update products set auto_held=true where id=$1', [p.id]);
        if (p.status === 'published') held.add(p.owner_id);
      } else if (move >= STEP - EDGE) { await apply(q, p, now); changed++; }
      else if (p.auto_held) await q('update products set auto_held=false where id=$1', [p.id]);
    }
    for (const owner of held) await notify(q, owner, 'pi_rate_hold');
    return { changed, held: held.size };
  });
}

/** Le vendeur accepte le nouveau cours pour ses prix gelés. */
export async function releaseHeld(db: Db, storeId: number, rate: PiRate) {
  return db.tx(async q => {
    let changed = 0;
    for (const p of await q(`${SELECT} and p.auto_held and p.store_id=$1 order by p.id for update of p`, [storeId])) {
      const now = rate[p.fiat_currency as Currency];
      if (now) { await apply(q, p, now); changed++; }
    }
    return changed;
  });
}
