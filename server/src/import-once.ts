/** Reprise unique du catalogue du marchand. À retirer une fois exécutée. */
import type { Db } from './db.ts';
import { reindex } from './merchant.ts';

const SOURCE = 'https://agora-mundo.onrender.com';

export async function importCatalog(db: Db, log: (m: string) => void, source = SOURCE) {
  const [owner] = await db.q(`select id from users where username='ADONASGO'`);
  const [{ n }] = await db.q('select count(*)::int n from products');
  if (!owner || n > 0 || (await db.q('select 1 from stores where owner_id=$1', [owner.id])).length) return;

  const get = async (path: string) => {
    const res = await fetch(source + path, { signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new Error(`lecture ${path} : ${res.status}`);
    return res;
  };
  const json = async (path: string) => (await get(path)).json() as Promise<any>;
  const media = new Map<string, { mime: string; bytes: Buffer }>();
  const load = async (url: string | null) => {
    if (!url || media.has(url)) return;
    const res = await get(url);
    media.set(url, { mime: res.headers.get('content-type')!.split(';')[0]!, bytes: Buffer.from(await res.arrayBuffer()) });
  };

  // Tout est lu avant d'écrire : en cas de coupure, rien n'est créé.
  const shop = await json('/api/stores/maell-shop');
  const found = await json('/api/products?store=maell-shop&limit=48');
  const list: any[] = Array.isArray(found) ? found : found.items ?? found.products;
  const products: any[] = [];
  for (const card of list) {
    const p = await json(`/api/products/${card.id}`);
    if (p.store_slug !== 'maell-shop') continue;
    for (const url of p.images) await load(url);
    products.push(p);
  }
  await load(shop.logo_url); await load(shop.banner_url);

  await db.tx(async q => {
    const urls = new Map<string, string>();
    for (const [old, m] of media) {
      const [row] = await q('insert into media(owner_id,mime,bytes) values($1,$2,$3) returning id', [owner.id, m.mime, m.bytes]);
      urls.set(old, `/api/media/${row.id}`);
    }
    // Ni validation, ni charte, ni portefeuille : le marchand les fait lui-même.
    const [store] = await q(`insert into stores(owner_id,slug,name,description,about,delivery_zones,logo_url,banner_url,country,city,address,contact,shipping_policy,return_policy,shipping_fee)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
      [owner.id, shop.slug, shop.name, shop.description ?? '', shop.about ?? '', JSON.stringify(shop.delivery_zones ?? []), urls.get(shop.logo_url) ?? null, urls.get(shop.banner_url) ?? null,
        shop.country ?? '', shop.city ?? '', shop.address, shop.contact ?? '', shop.shipping_policy ?? '', shop.return_policy ?? '', products[0]?.shipping_fee ?? 0]);
    for (const p of products.sort((a, b) => a.id - b.id)) {
      const [c] = await q('select id from categories where slug=$1', [p.category_slug]);
      const [row] = await q(`insert into products(store_id,category_id,title,description,brand,reference,condition,price,promo_price,attributes,delivery_terms,video_url,status)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'draft') returning id`,
        [store.id, c.id, p.title, p.description ?? '', p.brand ?? '', p.reference ?? '', p.condition, p.price, p.promo_price, JSON.stringify(p.attributes ?? {}), p.delivery_terms ?? '', p.video_url]);
      for (const [i, url] of p.images.entries()) await q('insert into product_images(product_id,url,position) values($1,$2,$3)', [row.id, urls.get(url), i]);
      for (const v of p.variants) await q('insert into product_variants(product_id,label,stock) values($1,$2,$3)', [row.id, v.label, v.stock]);
    }
    await reindex(q, 's.id', store.id);
  });
  log(`Reprise du catalogue : ${products.length} produits, ${media.size} images`);
}
