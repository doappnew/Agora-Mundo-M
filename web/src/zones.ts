import { lang } from './i18n.ts';

export interface Zone { country: string; city: string; fee: number; delay: string }
export const normKey = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const zonesOf = (s: { delivery_zones: Zone[]; country: string; shipping_fee: string | number }): Zone[] =>
  s.delivery_zones.length ? s.delivery_zones : [{ country: s.country, city: '', fee: Number(s.shipping_fee), delay: '' }];
export function findZone(zones: Zone[], country: string, city: string): Zone | undefined {
  const here = zones.filter(z => normKey(z.country) === normKey(country));
  return here.find(z => z.city && normKey(z.city) === normKey(city)) ?? here.find(z => !z.city);
}

const CODES = 'AF ZA AL DZ DE AD AO SA AR AM AU AT AZ BH BD BE BJ BY BO BA BW BR BG BF BI KH CM CA CV CL CN CY CO KM CG CD KR CI CR HR CU DK DJ EG AE EC ER ES EE SZ US ET FI FR GA GM GE GH GR GT GN GQ GW GY HT HN HK HU IN ID IQ IR IE IS IL IT JM JP JO KZ KE KW LA LS LV LB LR LY LI LT LU MK MG MY MW MV ML MT MA MU MR MX MD MC MN ME MZ MM NA NP NI NE NG NO NZ OM UG UZ PK PA PY NL PE PH PL PT QA CF DO RO GB RU RW SN RS SC SL SG SK SI SO SD SS LK SE CH SR SY TJ TW TZ TD CZ TH TL TG TT TN TM TR UA UY VE VN YE ZM ZW'.split(' ');
const names = new Intl.DisplayNames([lang === 'fr' ? 'fr' : 'en'], { type: 'region' });
const fr = new Intl.DisplayNames(['fr'], { type: 'region' });
/** La valeur enregistrée est toujours le nom français ; seul l'affichage suit la langue. */
export const COUNTRIES = CODES.map(c => ({ value: fr.of(c)!, label: names.of(c)! })).sort((a, b) => a.label.localeCompare(b.label));
export const countryValue = (s: string) => COUNTRIES.find(c => normKey(c.value) === normKey(s))?.value ?? s;
