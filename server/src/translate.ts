import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Ctx } from './http.ts';

/**
 * Les textes saisis par les vendeurs (titres, descriptions, caractéristiques) sont montrés en anglais
 * aux visiteurs qui ont choisi l'anglais. Chaque texte est traduit une seule fois par MyMemory
 * (service public, sans clé) puis gardé en base. En cas d'échec, l'original reste affiché.
 */
const ROUTES = new Set(['/api/home', '/api/products', '/api/products/:id', '/api/stores', '/api/stores/:slug', '/api/cart', '/api/orders']);
const KEYS = new Set(['title', 'description', 'delivery_terms', 'shipping_policy', 'return_policy', 'about', 'label', 'delay']);
const hash = (s: string) => createHash('md5').update(s).digest('hex');

/** Le service refuse plus de 500 octets : on découpe par lignes puis par phrases. */
export function pieces(text: string, max = 450): string[] {
  const out: string[] = [];
  let cur = '';
  for (const part of text.split(/(\n|(?<=[.!?;:,])\s+|\s+)/)) {
    if (cur && Buffer.byteLength(cur + part) > max) { out.push(cur); cur = ''; }
    cur += part;
  }
  if (cur) out.push(cur);
  return out;
}

export function translation(app: FastifyInstance, { db, config }: Ctx) {
  let pauseUntil = 0;
  const running = new Set<string>();

  async function fetchOne(source: string) {
    const key = hash(source);
    if (running.has(key) || Date.now() < pauseUntil) return;
    running.add(key);
    try {
      let en = '';
      for (const piece of pieces(source)) {
        if (!piece.trim()) { en += piece; continue; }
        const r = await fetch(`https://api.mymemory.translated.net/get?${new URLSearchParams({ q: piece.trim(), langpair: 'fr|en' })}`, { signal: AbortSignal.timeout(6000) });
        const data: any = await r.json();
        if (!r.ok || Number(data.responseStatus) !== 200 || !data.responseData?.translatedText) throw new Error(`MyMemory ${data.responseStatus ?? r.status}`);
        en += data.responseData.translatedText + (/\s$/.test(piece) ? piece.match(/\s+$/)![0] : '');
      }
      await db.q('insert into translations(hash,en) values($1,$2) on conflict do nothing', [key, en]);
    } catch (e) {
      pauseUntil = Date.now() + 10 * 60_000; // quota ou panne : on réessaiera plus tard
      app.log.warn(`traduction: ${(e as Error).message}`);
    } finally { running.delete(key); }
  }

  const visit = (node: any, fn: (s: string) => string): any => {
    if (Array.isArray(node)) return node.map(n => visit(n, fn));
    if (!node || typeof node !== 'object' || node instanceof Date) return node;
    return Object.fromEntries(Object.entries(node).map(([k, v]) => {
      if (k === 'attributes' && v && typeof v === 'object') return [k, Object.fromEntries(Object.entries(v).map(([a, b]) => [fn(a), typeof b === 'string' ? fn(b) : b]))];
      if (typeof v === 'string') return [k, KEYS.has(k) && v.trim() ? fn(v) : v];
      return [k, visit(v, fn)];
    }));
  };

  app.addHook('preSerialization', async (req, reply, payload) => {
    if (req.method !== 'GET' || req.headers['x-lang'] !== 'en' || reply.statusCode !== 200 || !ROUTES.has(req.routeOptions.url ?? '')) return payload;
    const sources = new Set<string>();
    visit(payload, s => (sources.add(s), s));
    if (!sources.size) return payload;
    const list = [...sources];
    const read = async () => new Map((await db.q('select hash,en from translations where hash=any($1)', [list.map(hash)])).map(r => [r.hash as string, r.en as string]));
    let known = await read();
    const missing = list.filter(s => !known.has(hash(s))).slice(0, 40);
    if (missing.length && config.NODE_ENV === 'production') {
      // On attend au plus 3 secondes ; le reste se termine en arrière-plan.
      const work = (async () => { for (const s of missing) await fetchOne(s); })().catch(() => {});
      await Promise.race([work, new Promise(r => setTimeout(r, 3000))]);
      known = await read();
    }
    return visit(payload, s => known.get(hash(s)) ?? s);
  });
}
