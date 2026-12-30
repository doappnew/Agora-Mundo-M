/** Reprise unique des brouillons du marchand. À retirer une fois exécutée. */
import type { Db } from './db.ts';
import { reindex } from './merchant.ts';

export async function importDrafts(db: Db, log: (m: string) => void, source = 'https://agora-mundo.onrender.com') {
  const [store] = await db.q(`select s.id,s.owner_id from stores s where slug='maell-shop'`);
  const [{ n }] = await db.q('select count(*)::int n from products');
  if (!store || n !== 16) return;
  const get = async (path: string) => {
    const res = await fetch(source + path, { signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new Error(`lecture ${path} : ${res.status}`);
    return res;
  };
  const list = await (await get('/api/media/176980f1-fb9e-41c5-9bed-874b2be23b56')).json() as any[];
  const media = new Map<string, { mime: string; bytes: Buffer }>();
  for (const url of list.flatMap(p => p.i as string[])) {
    if (media.has(url)) continue;
    const res = await get(url);
    media.set(url, { mime: res.headers.get('content-type')!.split(';')[0]!, bytes: Buffer.from(await res.arrayBuffer()) });
  }
  await db.tx(async q => {
    const urls = new Map<string, string>();
    for (const [old, m] of media) {
      const [row] = await q('insert into media(owner_id,mime,bytes) values($1,$2,$3) returning id', [store.owner_id, m.mime, m.bytes]);
      urls.set(old, `/api/media/${row.id}`);
    }
    for (const p of list) {
      const [c] = await q('select id from categories where slug=$1', [p.c]);
      const [row] = await q(`insert into products(store_id,category_id,title,description,brand,reference,condition,price,promo_price,attributes,delivery_terms,video_url,status)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'draft') returning id`,
        [store.id, c.id, p.t, p.d, p.b, p.r, p.k, p.p, p.pp, JSON.stringify(p.a ?? {}), p.dt, p.v]);
      for (const [i, url] of (p.i as string[]).entries()) await q('insert into product_images(product_id,url,position) values($1,$2,$3)', [row.id, urls.get(url), i]);
      for (const [label, stock] of p.vs) await q('insert into product_variants(product_id,label,stock) values($1,$2,$3)', [row.id, label, stock]);
    }
    await reindex(q, 's.id', store.id);
  });
  log(`Reprise des brouillons : ${list.length} produits, ${media.size} images`);
}
