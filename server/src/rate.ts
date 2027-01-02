/** Cours indicatif de Pi, pour la calculette de prix des vendeurs. Il ne sert jamais à un paiement. */
export interface PiRate { usd: number; eur: number | null; xof: number | null; source: string; at: string }

const XOF_PER_EUR = 655.957; // parité fixe du franc CFA
const TTL = 10 * 60_000;
let cache: { rate: PiRate; until: number } | undefined;
export const clearRateCache = () => { cache = undefined; };
/** Réservé aux tests : impose un cours sans appel réseau. */
export const setRateCache = (rate: PiRate) => { cache = { rate, until: Date.now() + TTL }; };

const positive = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const json = async (get: typeof fetch, url: string) => {
  const r = await get(url, { signal: AbortSignal.timeout(5000), headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`cours ${new URL(url).hostname} ${r.status}`);
  return r.json() as Promise<any>;
};
const make = (usd: number, eur: number | null, source: string): PiRate => ({ usd, eur, xof: eur && eur * XOF_PER_EUR, source, at: new Date().toISOString() });

/** Taux du dollar, pour les sources qui ne cotent Pi qu'en dollars. Mis à jour une fois par jour par le fournisseur. */
async function dollarRates(get: typeof fetch) {
  const r = (await json(get, 'https://open.er-api.com/v6/latest/USD')).rates;
  return { eur: positive(r?.EUR), xof: positive(r?.XOF) };
}

async function coingecko(get: typeof fetch) {
  const p = (await json(get, 'https://api.coingecko.com/api/v3/simple/price?ids=pi-network&vs_currencies=usd,eur'))['pi-network'];
  const usd = positive(p?.usd);
  if (!usd) throw new Error('cours coingecko illisible');
  return make(usd, positive(p.eur), 'CoinGecko');
}
async function okx(get: typeof fetch) {
  const usd = positive((await json(get, 'https://www.okx.com/api/v5/market/ticker?instId=PI-USDT')).data?.[0]?.last);
  if (!usd) throw new Error('cours okx illisible');
  return make(usd, null, 'OKX');
}

export async function piRate(get: typeof fetch = fetch, warn: (m: string) => void = () => {}): Promise<PiRate | null> {
  if (cache && cache.until > Date.now()) return cache.rate;
  for (const source of [coingecko, okx]) {
    try {
      const rate = await source(get);
      if (!rate.eur) {
        try {
          const fx = await dollarRates(get);
          rate.eur = fx.eur && rate.usd * fx.eur;
          rate.xof = fx.xof && rate.usd * fx.xof;
        } catch (e: any) { warn(e.message); }
      }
      // Un cours incomplet est redemandé vite.
      cache = { rate, until: Date.now() + (rate.xof ? TTL : 60_000) };
      return rate;
    } catch (e: any) { warn(e.message); }
  }
  return null;
}
