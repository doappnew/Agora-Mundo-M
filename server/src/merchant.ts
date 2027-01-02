import { CHARTER_VERSION, openDispute } from './rules.ts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Q } from './db.ts';
import { activeSubscription, amount, audit, fail, guards, id, notify, notifyReviewers, parse, requireSubscription, type Ctx } from './http.ts';
import { balances } from './finance.ts';
import { releasePayment } from './payments.ts';
import { piRate } from './rate.ts';
import { identityComplete, imageMime, saveName } from './identity.ts';
import { LEVELS, sellerLevel } from './levels.ts';
import { CURRENCIES, piPrices, releaseHeld } from './auto-price.ts';

const text = (max: number) => z.string().trim().max(max).default('');
const media = z.string().regex(/^\/api\/media\/[0-9a-f-]{36}$/, 'Image non reconnue');
const storeBody = z.object({
  name: z.string().trim().min(3).max(60), slug: z.string().regex(/^[a-z0-9-]{3,40}$/, 'Identifiant : 3 à 40 caractères, minuscules, chiffres et tirets'),
  description: text(500), about: text(2000), country: z.string().trim().min(2).max(60), city: z.string().trim().min(1).max(80),
  address: text(200), contact: text(100), shipping_policy: text(2000), return_policy: text(2000),
  shipping_fee: z.coerce.number().min(0).max(1e6).default(0),
  wallet_address: z.union([z.string().regex(/^G[A-Z2-7]{55}$/, 'Adresse publique Pi invalide (commence par G)'), z.literal('')]).default(''),
  logo_url: media.nullish(), banner_url: media.nullish(),
  charterAccepted: z.literal(true).optional(),
  full_name: z.string().trim().max(120).optional(), pi_username: z.string().trim().transform(v => v.replace(/^@+/, '')).pipe(z.string().max(60)).optional(), identityConsent: z.literal(true).optional(),
  delivery_zones: z.array(z.object({ country: z.string().trim().min(2).max(60), city: text(80), fee: z.coerce.number().min(0).max(1e6), delay: text(60) })).max(40).optional(),
});
const productBody = z.object({
  title: z.string().trim().min(3).max(120), category_id: z.number().int(), description: text(5000), brand: text(60),
  reference: text(60), condition: z.enum(['new', 'used', 'refurbished']).default('new'),
  price: amount.optional(), promo_price: amount.nullish(),
  // Prix automatique : montants en devise, le serveur calcule le prix en Pi.
  auto_price: z.boolean().default(false), fiat_currency: z.enum(CURRENCIES).nullish(), fiat_price: amount.nullish(), fiat_promo: amount.nullish(),
  attributes: z.record(z.string().max(30), z.string().max(100)).default({}), delivery_terms: text(1000),
  images: z.array(media).max(8).default([]),
  variants: z.array(z.object({ id: z.number().int().optional(), label: text(80), stock: z.number().int().min(0).max(1e6) })).min(1).max(50),
});

/** Texte indexé pour la recherche : titre, marque, boutique et catégorie. */
export const reindex = (q: Q, where: string, value: number) => q(`update products p set search=lower(unaccent(
  concat_ws(' ',p.title,p.brand,s.name,c.name_fr,c.name_en))) from stores s, categories c
  where s.id=p.store_id and c.id=p.category_id and ${where}=$1`, [value]);

export function merchantRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, config } = ctx;
  const g = guards(ctx);

  app.get('/api/plans', async () => db.q(`select p.*, (select rate from commission_rules where category_id is null and store_id is null) commission_rate
    from subscription_plans p where p.active and p.code='lifetime'`));

  app.post('/api/merchant/subscribe', async req => {
    const u = await g.user(req);
    parse(z.object({ acceptTerms: z.literal(true) }), req.body);
    const [plan] = await db.q(`select * from subscription_plans where code='lifetime' and active`);
    if (!plan) fail(404, "L'inscription marchand est momentanément fermée");
    return db.tx(async q => {
      await q('select 1 from users where id=$1 for update', [u.id]);
      if ((await q(`select 1 from subscriptions where user_id=$1 and period='life'`, [u.id])).length) fail(409, 'Vous êtes déjà marchand à vie');
      for (const old of await q(`select id from payments where user_id=$1 and purpose='subscription' and status='created' and pi_payment_id is null for update`, [u.id]))
        await releasePayment(q, old.id);
      const [p] = await q(`insert into payments(user_id,purpose,plan_id,period,amount) values($1,'subscription',$2,'life',$3) returning id`,
        [u.id, plan.id, plan.price_monthly]);
      await audit(q, u.id, 'merchant.terms_accepted', `payment:${p.id}`);
      return { ref: p.id, amount: Number(plan.price_monthly), memo: `${config.APP_NAME} - inscription marchand à vie` };
    });
  });

  app.post('/api/media', { bodyLimit: 1_000_000 }, async req => {
    const u = await g.user(req);
    const buyer = (await db.q(`select 1 from orders where buyer_id=$1 and status='paid' limit 1`, [u.id])).length > 0;
    // Un visiteur qui discute avec un vendeur peut joindre quelques photos.
    const [{ chat, sent }] = await db.q(`select exists(select 1 from messages where customer_id=$1 union all select 1 from support_messages where user_id=$1) chat,(select count(*)::int from media where owner_id=$1) sent`, [u.id]);
    if (!buyer && !(chat && sent < 40)) await requireSubscription(db.q, u.id);
    const { data } = parse(z.object({ data: z.string().max(900_000) }), req.body);
    const bytes = Buffer.from(data, 'base64');
    const mime = imageMime(bytes);
    const [{ n }] = await db.q('select count(*)::int n from media where owner_id=$1', [u.id]);
    if (n >= 2000) fail(409, "Limite d'images atteinte");
    const [m] = await db.q('insert into media(owner_id,mime,bytes) values($1,$2,$3) returning id', [u.id, mime, bytes]);
    return { url: `/api/media/${m.id}` };
  });

  const ownMedia = async (userId: number, urls: (string | null | undefined)[]) => {
    const ids = [...new Set(urls.filter(Boolean).map(u => u!.split('/').pop()!))];
    if (!ids.length) return;
    const [{ n }] = await db.q('select count(*)::int n from media where owner_id=$1 and id=any($2::uuid[])', [userId, ids]);
    if (n !== ids.length) fail(403, 'Image non autorisée');
  };

  app.get('/api/merchant/store', async req => (await g.store(req)).store);
  app.put('/api/merchant/store', async req => {
    const u = await g.user(req);
    await requireSubscription(db.q, u.id);
    const b = parse(storeBody, req.body);
    await ownMedia(u.id, [b.logo_url, b.banner_url]);
    const cols = ['name', 'slug', 'description', 'about', 'country', 'city', 'address', 'contact', 'shipping_policy', 'return_policy', 'shipping_fee', 'wallet_address', 'logo_url', 'banner_url'] as const;
    const values = cols.map(c => (c === 'wallet_address' ? b[c] || null : b[c] ?? null));
    try {
      return await db.tx(async q => {
        const [old] = await q('select * from stores where owner_id=$1 for update', [u.id]);
        if (b.full_name || b.pi_username) {
          if (!b.full_name || !b.pi_username) fail(400, 'Indiquez votre nom complet et votre nom d’utilisateur Pi');
          if (!/\S+\s+\S+/.test(b.full_name!)) fail(400, 'Écrivez votre nom complet : prénom et nom');
          if (!b.identityConsent && !(await q('select 1 from seller_identity where user_id=$1', [u.id])).length) fail(400, 'Acceptez la conservation de votre dossier de vérification');
          await saveName(q, u.id, b.full_name!, b.pi_username!);
        }
        // Une boutique déjà validée reste modifiable ; toute autre demande exige le dossier complet.
        if (old?.verification !== 'verified' && !(await identityComplete(q, u.id)))
          fail(400, 'Dossier incomplet : nom complet, nom d’utilisateur Pi et les deux captures Pi sont obligatoires');
        const [s] = old
          ? await q(`update stores set ${cols.map((c, i) => `${c}=$${i + 2}`)} where id=$1 returning *`, [old.id, ...values])
          : await q(`insert into stores(owner_id,${cols}) values($1,${cols.map((_, i) => `$${i + 2}`)}) returning *`, [u.id, ...values]);
        // Changer d'identité commerciale ou de portefeuille remet la vérification en cause.
        if (old && (old.name !== s.name || old.wallet_address !== s.wallet_address)) {
          await q(`update stores set verification='unverified' where id=$1`, [s.id]);
          s.verification = 'unverified';
        }
        // Toute boutique non validée repart en file d'examen lorsqu'elle est enregistrée.
        if (s.verification !== 'verified') {
          await q('update stores set review_note=null where id=$1', [s.id]);
          s.review_note = null;
          if (!old || old.review_note || old.verification === 'verified') await notifyReviewers(q, { store: s.name });
        }
        if (!s.charter_version || s.charter_version < CHARTER_VERSION) {
          if (!b.charterAccepted) fail(400, 'Lisez et acceptez la charte des vendeurs avant d’envoyer votre demande');
          [{ charter_version: s.charter_version }] = await q('update stores set charter_version=$2, charter_accepted_at=now() where id=$1 returning charter_version', [s.id, CHARTER_VERSION]);
        }
        if (b.delivery_zones) [{ delivery_zones: s.delivery_zones }] = await q('update stores set delivery_zones=$2::jsonb where id=$1 returning delivery_zones', [s.id, JSON.stringify(b.delivery_zones)]);
        await reindex(q, 's.id', s.id);
        await audit(q, u.id, old ? 'store.updated' : 'store.created', `store:${s.id}`, { wallet: s.wallet_address });
        return s;
      });
    } catch (e: any) { if (e.code === '23505') fail(409, 'Cet identifiant de boutique est déjà pris'); throw e; }
  });

  app.get('/api/merchant/pi-rate', async req => {
    await g.store(req);
    return (await piRate(fetch, m => req.log.warn(m))) ?? fail(503, 'Cours indisponible : saisissez-le vous-même');
  });

  app.get('/api/merchant/level', async req => ({ ...await sellerLevel(db.q, (await g.store(req)).store.id), steps: LEVELS }));

  // Dernier mouvement important du cours, tant que des produits publiés n'ont pas été revus depuis.
  app.get('/api/merchant/rate-alert', async req => {
    const { store } = await g.store(req);
    const [row] = await db.q(`select s.value->>'from' "from", s.value->>'to' "to", s.value->>'at' "at",
      (select count(*)::int from products p where p.store_id=$1 and p.status='published' and not p.auto_price and p.updated_at < (s.value->>'at')::timestamptz) products
      from platform_settings s where s.key='pi_rate_alert'`, [store.id]);
    const [{ held }] = await db.q(`select count(*)::int held from products where store_id=$1 and auto_held and status='published'`, [store.id]);
    return { alert: row?.products ? { from: Number(row.from), to: Number(row.to), at: row.at, products: row.products } : null, held };
  });
  app.post('/api/merchant/products/apply-rate', async req => {
    const { store } = await g.store(req);
    const rate = await piRate(fetch, m => req.log.warn(m)) ?? fail(503, 'Cours indisponible : réessayez plus tard');
    return { changed: await releaseHeld(db, store.id, rate!) };
  });

  app.get('/api/merchant/products', async req => {
    const { store } = await g.store(req);
    return db.q(`select p.*, (select coalesce(json_agg(url order by position),'[]') from product_images i where i.product_id=p.id) images,
      (select coalesce(json_agg(json_build_object('id',v.id,'label',v.label,'stock',v.stock) order by v.id),'[]') from product_variants v where v.product_id=p.id and v.active) variants
      from products p where store_id=$1 and status<>'archived' order by id desc limit 500`, [store.id]);
  });

  async function save(req: any, productId?: number) {
    const { user, store } = await g.store(req);
    const sub = await requireSubscription(db.q, user.id);
    const b = parse(productBody, req.body);
    if ((b.auto_price ? b.fiat_promo : b.promo_price) && !sub.promotions) fail(402, "Les promotions ne sont pas incluses dans votre formule");
    let prices: { price: number; promo_price: number | null }, rate: number | null = null;
    if (b.auto_price) {
      if (!b.fiat_currency || !b.fiat_price) fail(400, 'Indiquez le prix en devise');
      if (b.fiat_promo && b.fiat_promo >= b.fiat_price!) fail(400, 'Le prix promotionnel doit être inférieur au prix');
      rate = (await piRate(fetch, m => req.log.warn(m)))?.[b.fiat_currency!] ?? null;
      // Cours injoignable : un produit déjà automatique garde le dernier cours connu.
      if (!rate && productId) rate = Number((await db.q('select auto_rate from products where id=$1 and store_id=$2 and auto_price and fiat_currency=$3', [productId, store.id, b.fiat_currency]))[0]?.auto_rate) || null;
      if (!rate) fail(503, 'Cours indisponible pour le moment : choisissez un prix fixe en Pi, ou réessayez plus tard');
      prices = piPrices(b.fiat_price!, b.fiat_promo ?? null, rate!);
    } else {
      if (!b.price) fail(400, 'Indiquez le prix en Pi');
      if (b.promo_price && b.promo_price >= b.price!) fail(400, 'Le prix promotionnel doit être inférieur au prix');
      prices = { price: b.price!, promo_price: b.promo_price ?? null };
    }
    await ownMedia(user.id, b.images);
    return db.tx(async q => {
      if (!(await q('select 1 from categories where id=$1 and active', [b.category_id])).length) fail(400, 'Catégorie inconnue');
      const values = [b.title, b.category_id, b.description, b.brand, b.reference, b.condition, prices.price, prices.promo_price, b.attributes, b.delivery_terms,
        b.auto_price, b.auto_price ? b.fiat_currency : null, b.auto_price ? b.fiat_price : null, b.auto_price ? b.fiat_promo ?? null : null, rate];
      const cols = 'title,category_id,description,brand,reference,condition,price,promo_price,attributes,delivery_terms,auto_price,fiat_currency,fiat_price,fiat_promo,auto_rate';
      const [p] = productId
        ? await q(`update products set (${cols},auto_held,updated_at)=($3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,false,now()) where id=$1 and store_id=$2 returning id,status`, [productId, store.id, ...values])
        : await q(`insert into products(store_id,${cols}) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning id,status`, [store.id, ...values]);
      if (!p) fail(404, 'Produit introuvable');
      await q('delete from product_images where product_id=$1', [p.id]);
      for (const [i, url] of b.images.entries()) await q('insert into product_images(product_id,url,position) values($1,$2,$3)', [p.id, url, i]);
      const keep: number[] = [];
      for (const v of b.variants) {
        const [row] = v.id
          ? await q('update product_variants set label=$3,stock=$4,active=true where id=$1 and product_id=$2 returning id', [v.id, p.id, v.label, v.stock])
          : await q('insert into product_variants(product_id,label,stock) values($1,$2,$3) returning id', [p.id, v.label, v.stock]);
        if (!row) fail(404, 'Variante introuvable');
        keep.push(row.id);
      }
      await q('update product_variants set active=false where product_id=$1 and not (id=any($2::bigint[]))', [p.id, keep]);
      // Un produit publié qui devient incomplet repasse en brouillon.
      if (p.status === 'published' && (!b.images.length || b.description.length < 20))
        await q(`update products set status='draft' where id=$1`, [p.id]);
      await reindex(q, 'p.id', p.id);
      return { id: p.id };
    });
  }
  app.post('/api/merchant/products', async req => save(req));
  app.put<{ Params: { id: string } }>('/api/merchant/products/:id', async req => save(req, id(req.params.id)));

  app.post<{ Params: { id: string } }>('/api/merchant/products/:id/status', async req => {
    const { user, store } = await g.store(req);
    const { status } = parse(z.object({ status: z.enum(['draft', 'published', 'archived']) }), req.body);
    return db.tx(async q => {
      await q('select 1 from stores where id=$1 for update', [store.id]); // sérialise le contrôle du quota
      const [p] = await q('select * from products where id=$1 and store_id=$2', [id(req.params.id), store.id]);
      if (!p) fail(404, 'Produit introuvable');
      if (p.status === 'blocked') fail(403, 'Produit bloqué par la modération');
      if (status === 'published') {
        const sub = await requireSubscription(q, user.id);
        const [{ images }] = await q('select count(*)::int images from product_images where product_id=$1', [p.id]);
        const missing = [p.description.length < 20 && 'description (20 caractères minimum)', Number(p.price) <= 0 && 'prix', !images && 'photo'].filter(Boolean);
        if (missing.length) fail(422, `Il manque : ${missing.join(', ')}`);
        const [{ n }] = await q(`select count(*)::int n from products where store_id=$1 and status='published' and id<>$2`, [store.id, p.id]);
        if (sub.max_products && n >= sub.max_products) fail(402, `Votre formule est limitée à ${sub.max_products} produits publiés`);
      }
      await q('update products set status=$2,updated_at=now() where id=$1', [p.id, status]);
      return { ok: true };
    });
  });

  // Les commandes restent traitables même après expiration de l'abonnement.
  app.get('/api/merchant/orders', async req => {
    const { store } = await g.store(req);
    return db.q(`select so.id,so.status,so.items_total,so.shipping_fee,so.commission,so.tracking,so.shipping_proof,so.receipt_signed_at,o.created_at,o.address,u.username customer,
      (select json_agg(json_build_object('title',i.title,'label',i.variant_label,'quantity',i.quantity,'price',i.unit_price)) from order_items i where i.sub_order_id=so.id) items
      from sub_orders so join orders o on o.id=so.order_id join users u on u.id=o.buyer_id
      where so.store_id=$1 and o.status='paid' order by so.id desc limit 200`, [store.id]);
  });
  app.post<{ Params: { id: string } }>('/api/merchant/orders/:id/status', async req => {
    const { user, store } = await g.store(req);
    const b = parse(z.object({ status: z.enum(['preparing', 'shipped', 'out_for_delivery', 'refused']), tracking: z.string().trim().max(80).optional(), proof: media.optional(), reason: z.string().max(500).optional() }), req.body);
    if (b.status === 'shipped' && (b.tracking?.length ?? 0) < 4 && !b.proof) fail(400, 'Ajoutez un numéro de suivi ou une photo de l’envoi');
    const from: Record<string, string[]> = { preparing: ['paid'], shipped: ['preparing'], out_for_delivery: ['shipped'], refused: ['paid', 'preparing'] };
    await db.tx(async q => {
      const [s] = await q('select so.*,o.buyer_id from sub_orders so join orders o on o.id=so.order_id where so.id=$1 and so.store_id=$2 for update of so', [id(req.params.id), store.id]);
      if (!s) fail(404, 'Commande introuvable');
      if (!from[b.status].includes(s.status)) fail(409, 'Changement de statut impossible');
      if (b.proof && !(await q('select 1 from media where id=$1 and owner_id=$2', [b.proof.slice(-36), user.id])).length) fail(400, 'Image non reconnue');
      const next = b.status === 'refused' ? 'disputed' : b.status;
      // Le client a déjà payé : le refus ouvre un litige, l'administration rembourse.
      if (b.status === 'refused') await openDispute(q, s as any, user.id, `Refus du marchand : ${b.reason ?? 'sans précision'}`);
      await q('update sub_orders set status=$2, tracking=coalesce($3,tracking), shipping_proof=coalesce($4,shipping_proof) where id=$1', [s.id, next, b.tracking ?? null, b.proof ?? null]);
      await notify(q, s.buyer_id, 'order_status', { subOrder: s.id, status: next });
      await audit(q, user.id, `order.${next}`, `sub_order:${s.id}`);
    });
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>('/api/merchant/orders/:id/report-buyer', async req => {
    const { user, store } = await g.store(req);
    const { reason } = parse(z.object({ reason: z.string().trim().min(10).max(1000) }), req.body);
    const [s] = await db.q(`select so.id from sub_orders so join orders o on o.id=so.order_id where so.id=$1 and so.store_id=$2 and o.status='paid'`, [id(req.params.id), store.id]);
    if (!s) fail(404, 'Commande introuvable');
    if ((await db.q(`select 1 from reports where sub_order_id=$1 and kind='buyer' and status='open'`, [s.id])).length) fail(409, 'Signalement déjà envoyé');
    await db.q(`insert into reports(user_id,sub_order_id,kind,reason) values($1,$2,'buyer',$3)`, [user.id, s.id, reason]);
    await notifyReviewers(db.q, { store: store.name }, 'buyer_report');
    return { ok: true };
  });

  app.get('/api/merchant/finance', async req => {
    const { store } = await g.store(req);
    const [balance, entries, payouts] = await Promise.all([
      balances(db.q, store.id),
      db.q('select account,kind,amount,sub_order_id,created_at from ledger_entries where store_id=$1 order by id desc limit 200', [store.id]),
      db.q('select amount,txid,wallet_address,created_at from payouts where store_id=$1 order by id desc limit 100', [store.id]),
    ]);
    return { balance, entries, payouts };
  });

  app.get('/api/merchant/stats', async req => {
    const { user, store } = await g.store(req);
    const { by } = parse(z.object({ by: z.enum(['day', 'week', 'month', 'year']).default('day') }), req.query);
    const sold = `from sub_orders so join orders o on o.id=so.order_id where so.store_id=$1 and o.status='paid' and so.status<>'refunded'`;
    const [counts] = await db.q(`select
      (select count(*)::int ${sold}) orders,
      (select count(*)::int ${sold} and so.status='paid') waiting,
      (select count(*)::int ${sold} and so.status='preparing') preparing,
      (select count(*)::int ${sold} and so.status in ('shipped','out_for_delivery')) shipped,
      (select count(*)::int ${sold} and so.status='delivered') delivered,
      (select count(*)::int from products p where store_id=$1 and status='published' and exists(select 1 from product_variants v where v.product_id=p.id and active and stock>0)) available,
      (select count(*)::int from products p where store_id=$1 and status='published' and not exists(select 1 from product_variants v where v.product_id=p.id and active and stock>0)) out_of_stock`, [store.id]);
    const series = await db.q(`select date_trunc($2,o.paid_at) period, sum(so.items_total+so.shipping_fee) revenue, sum(so.commission) commission, count(*)::int orders
      ${sold} group by 1 order by 1 desc limit 30`, [store.id, by]);
    const sub = await activeSubscription(db.q, user.id);
    // Classements détaillés réservés aux formules payant les statistiques avancées.
    const advanced = sub && sub.code !== 'starter' ? await db.q(`select title,views,sales, case when views>0 then round(100.0*sales/views,1) else 0 end conversion
      from products where store_id=$1 and status<>'archived' order by sales desc,views desc limit 20`, [store.id]) : null;
    return { counts, series: series.reverse(), products: advanced };
  });

  app.get('/api/merchant/reviews', async req => db.q(`select r.id,r.rating,r.comment,r.reply,p.title,u.username from reviews r join products p on p.id=r.product_id
    join users u on u.id=r.user_id where p.store_id=$1 order by r.id desc limit 100`, [(await g.store(req)).store.id]));
  app.post<{ Params: { id: string } }>('/api/merchant/reviews/:id', async req => {
    const { store } = await g.store(req);
    const { reply } = parse(z.object({ reply: z.string().trim().min(1).max(1000) }), req.body);
    const r = await db.q('update reviews r set reply=$3 from products p where p.id=r.product_id and r.id=$1 and p.store_id=$2 returning r.id', [id(req.params.id), store.id, reply]);
    return r.length ? { ok: true } : fail(404, 'Avis introuvable');
  });

}
