import { sellerLevel } from './levels.ts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { fail, id, parse, type Ctx } from './http.ts';

/** Seuls les produits publiés d'une boutique active et abonnée sont visibles. */
export const VISIBLE = `p.status='published' and s.status='active' and s.verification='verified' and exists(select 1 from subscriptions x
  where x.user_id=s.owner_id and not x.suspended and now()>=x.starts_at and now()<x.ends_at)`;
export const CARD = `select p.id,p.title,p.price,p.promo_price,p.rating,p.rating_count,p.sales,s.country,s.city,
  extract(year from s.created_at)::int since,
  s.name store_name,s.slug store_slug,s.verification,
  (select url from product_images i where i.product_id=p.id order by position,id limit 1) image,
  (select coalesce(sum(stock),0)::int from product_variants v where v.product_id=p.id and v.active) stock,
  (select case when count(*)=1 then min(id) end from product_variants v where v.product_id=p.id and v.active) only_variant
  from products p join stores s on s.id=p.store_id`;

export function publicRoutes(app: FastifyInstance, { db, config }: Ctx) {
  const cards = (tail: string, params: unknown[] = []) => db.q(`${CARD} where ${VISIBLE} ${tail}`, params);
  const categories = () => db.q(`select id,parent_id,slug,name_fr,name_en,icon,image_url,description from categories where active order by position,id`);
  const stores = (order: string) => db.q(`select s.slug,s.name,s.city,s.country,s.logo_url,s.banner_url,s.verification,
     (select count(*)::int from products p where p.store_id=s.id and p.status='published') products
     from stores s where s.status='active' and s.verification='verified' order by ${order} limit 8`);

  app.get('/api/config', async () => ({ appName: config.APP_NAME }));
  app.get('/api/categories', categories);
  app.get('/api/home', async () => {
    const [cats, popular, recent, best, rated, promos, featured, newest] = await Promise.all([
      categories(), cards('order by p.views desc, p.id desc limit 8'), cards('order by p.created_at desc limit 8'),
      cards('and p.sales>0 order by p.sales desc limit 8'), cards('and p.rating_count>0 order by p.rating desc,p.rating_count desc limit 8'),
      cards('and p.promo_price is not null order by p.updated_at desc limit 8'),
      stores(`(s.verification='verified') desc, s.id`), stores('s.created_at desc'),
    ]);
    return { categories: cats, popular, recent, best, rated, promos, featured, newest };
  });

  app.get('/api/products', async req => {
    const f = parse(z.object({
      q: z.string().max(80).optional(), category: z.string().max(60).optional(), store: z.string().max(60).optional(),
      country: z.string().max(60).optional(), min: z.coerce.number().min(0).optional(), max: z.coerce.number().min(0).optional(),
      available: z.enum(['1']).optional(), sort: z.enum(['popular', 'price_asc', 'price_desc', 'new', 'rating']).default('new'),
      page: z.coerce.number().int().min(1).max(500).default(1),
      ids: z.string().regex(/^\d{1,12}(,\d{1,12}){0,11}$/).optional(),
    }), req.query);
    const where: string[] = [], params: unknown[] = [];
    const add = (sql: (n: string) => string, v: unknown) => { params.push(v); where.push(sql(`$${params.length}`)); };
    for (const word of (f.q ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 6))
      add(n => `p.search like '%'||lower(unaccent(${n}))||'%'`, word.replace(/[\\%_]/g, '\\$&'));
    if (f.category) add(n => `p.category_id in (select c.id from categories c left join categories up on up.id=c.parent_id where c.slug=${n} or up.slug=${n})`, f.category);
    if (f.ids) add(n => `p.id = any(${n}::bigint[])`, f.ids.split(',').map(Number));
    if (f.store) add(n => `s.slug=${n}`, f.store);
    if (f.country) add(n => `lower(s.country)=lower(${n})`, f.country);
    if (f.min !== undefined) add(n => `coalesce(p.promo_price,p.price)>=${n}`, f.min);
    if (f.max !== undefined) add(n => `coalesce(p.promo_price,p.price)<=${n}`, f.max);
    if (f.available) where.push('exists(select 1 from product_variants v where v.product_id=p.id and v.active and v.stock>0)');
    const order = { popular: 'p.sales desc,p.views desc', price_asc: 'coalesce(p.promo_price,p.price)', price_desc: 'coalesce(p.promo_price,p.price) desc', new: 'p.created_at desc', rating: 'p.rating desc,p.rating_count desc' }[f.sort];
    const rows = await cards(`${where.map(w => `and ${w}`).join(' ')} order by ${order},p.id desc limit 25 offset ${(f.page - 1) * 24}`, params);
    return { items: rows.slice(0, 24), page: f.page, more: rows.length > 24 };
  });

  app.get('/api/suggest', async req => {
    const { q } = parse(z.object({ q: z.string().min(2).max(60) }), req.query);
    const like = q.replace(/[\\%_]/g, '\\$&');
    return db.q(`(select 'product' type, p.title label, p.id::text ref from products p join stores s on s.id=p.store_id
        where ${VISIBLE} and p.search like '%'||lower(unaccent($1))||'%' order by p.sales desc limit 5)
      union all (select 'store', name, slug from stores where status='active' and verification='verified' and unaccent(name) ilike '%'||unaccent($1)||'%' limit 3)
      union all (select 'category', name_fr, slug from categories where active and unaccent(name_fr||' '||name_en) ilike '%'||unaccent($1)||'%' limit 3)`, [like]);
  });

  app.get<{ Params: { id: string } }>('/api/products/:id', async req => {
    const pid = id(req.params.id);
    const [p] = await db.q(`select p.id,p.title,p.description,p.brand,p.reference,p.condition,p.price,p.promo_price,p.attributes,
        p.delivery_terms,p.video_url,p.rating,p.rating_count,s.id store_id,s.name store_name,s.slug store_slug,s.verification,
        s.shipping_fee,s.shipping_policy,s.return_policy,s.country,s.city,s.logo_url,s.delivery_zones,p.sales,c.name_fr category_name,c.slug category_slug
      from products p join stores s on s.id=p.store_id join categories c on c.id=p.category_id where p.id=$1 and ${VISIBLE}`, [pid]);
    if (!p) fail(404, 'Produit introuvable');
    await db.q('update products set views=views+1 where id=$1', [pid]);
    const [images, variants, reviews] = await Promise.all([
      db.q('select url from product_images where product_id=$1 order by position,id', [pid]),
      db.q('select id,label,stock from product_variants where product_id=$1 and active order by id', [pid]),
      db.q(`select r.rating,r.comment,r.reply,r.created_at,u.username from reviews r join users u on u.id=r.user_id where product_id=$1 order by r.id desc limit 30`, [pid]),
    ]);
    return { ...p, images: images.map(i => i.url), variants, reviews };
  });

  app.get('/api/stores', async () => db.q(`select s.slug,s.name,s.city,s.country,s.logo_url,s.banner_url,s.verification from stores s
     where s.status='active' and s.verification='verified' order by s.id desc limit 100`));
  app.get<{ Params: { slug: string } }>('/api/stores/:slug', async req => {
    const [s] = await db.q(`select id,slug,name,description,about,delivery_zones,logo_url,banner_url,country,city,address,contact,shipping_policy,return_policy,verification,
       (select round(avg(r.rating),2) from reviews r join products p on p.id=r.product_id where p.store_id=s.id) rating
       from stores s where slug=$1 and status='active' and verification='verified'`, [req.params.slug]);
    if (!s) fail(404, 'Boutique introuvable');
    const { level, clients, ratings } = await sellerLevel(db.q, s!.id);
    return { ...s, level, clients, ratings };
  });

  app.get<{ Params: { id: string } }>('/api/media/:id', async (req, reply) => {
    const [m] = await db.q('select mime,bytes from media where id=$1', [parse(z.uuid(), req.params.id)]);
    if (!m) fail(404, 'Image introuvable');
    return reply.header('cache-control', 'public, max-age=31536000, immutable').type(m.mime).send(m.bytes);
  });
}
