/** Zones de livraison : la même comparaison est faite dans web/src/zones.ts. */
export interface Zone { country: string; city: string; fee: number; delay: string }
interface StoreZones { delivery_zones: Zone[]; country: string; shipping_fee: string | number }

export const normKey = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Sans zone déclarée, la boutique ne dessert que son pays, à son tarif de livraison. */
export const zonesOf = (s: StoreZones): Zone[] => s.delivery_zones.length ? s.delivery_zones : [{ country: s.country, city: '', fee: Number(s.shipping_fee), delay: '' }];

/** La zone d'une ville précise l'emporte sur celle du pays entier. */
export function findZone(zones: Zone[], country: string, city: string): Zone | undefined {
  const here = zones.filter(z => normKey(z.country) === normKey(country));
  return here.find(z => z.city && normKey(z.city) === normKey(city)) ?? here.find(z => !z.city);
}
