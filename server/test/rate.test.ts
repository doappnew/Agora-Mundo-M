import { beforeEach, describe, expect, it } from 'vitest';
import { clearRateCache, piRate } from '../src/rate.ts';

const answer = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

describe('cours de Pi pour la calculette', () => {
  beforeEach(clearRateCache);
  it('lit CoinGecko, convertit en FCFA et garde le résultat en mémoire', async () => {
    let calls = 0;
    const get = (async () => { calls++; return answer({ 'pi-network': { usd: 0.05, eur: 0.04 } }); }) as typeof fetch;
    const r = (await piRate(get))!;
    expect([r.usd, r.eur, r.source]).toEqual([0.05, 0.04, 'CoinGecko']);
    expect(r.xof).toBeCloseTo(26.23828, 4);
    await piRate(get);
    expect(calls).toBe(1);
  });
  it('se replie sur OKX, puis rend null si tout échoue', async () => {
    const fallback = (async (url: any) => String(url).includes('okx') ? answer({ data: [{ last: '0.06' }] })
      : String(url).includes('er-api') ? answer({ rates: { EUR: 0.9, XOF: 590 } }) : answer({}, 429)) as typeof fetch;
    const r = (await piRate(fallback))!;
    expect(r.source).toBe('OKX');
    expect(r.xof).toBeCloseTo(35.4, 6);
    expect(r.eur).toBeCloseTo(0.054, 6);
    clearRateCache();
    const noFx = (async (url: any) => String(url).includes('okx') ? answer({ data: [{ last: '0.06' }] }) : answer({}, 429)) as typeof fetch;
    expect(await piRate(noFx)).toMatchObject({ usd: 0.06, eur: null, xof: null });
    clearRateCache();
    expect(await piRate((async () => answer({}, 500)) as typeof fetch)).toBeNull();
  });
});
