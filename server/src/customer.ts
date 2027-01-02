import { openDispute } from './rules.ts';
import { findZone, zonesOf } from './zones.ts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { activeSubscription, audit, fail, guards, id, notify, parse, signSession, type Ctx } from './http.ts';
import { CARD, VISIBLE } from './public.ts';
import { releaseFunds } from './finance.ts';
import { releasePayment, sweep } from './payments.ts';

/** À augmenter quand la politique change : chaque utilisateur devra l'accepter de nouveau. */
export const PRIVACY_VERSION = 2;

export const address = z.object({
  name: z.string().min(2).max(80), phone: z.string().min(6).max(30), line: z.string().min(3).max(200),
  city: z.string().min(1).max(80), country: z.string().min(2).max(60),
});

export function customerRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, pi, config } = ctx;
  const g = guards(ctx);

  app.post('/api/auth/pi', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async req => {
    const { accessToken } = parse(z.object({ accessToken: z.string().min(10).max(4000), privacyVersion: z.literal(PRIVACY_VERSION) }), req.body);
    const me = await pi.me(accessToken); // seule source de l'identité
    const [u] = await db.q(`insert into users(pi_uid,username,privacy_version,privacy_accepted_at) values($1,$2,$3,now())
      on conflict(pi_uid) do update set username=excluded.username,
        privacy_accepted_at=case when users.privacy_version=$3 then users.privacy_accepted_at else now() end,
        privacy_version=$3 returning id`, [me.uid, me.username, PRIVACY_VERSION]);
    return { token: await signSession(config, u.id) };
  });

  app.get('/api/me', async req => {
    const u = await g.user(req);
    const [store] = await db.q('select slug,name,status,verification from stores where owner_id=$1', [u.id]);
    const [{ unread }] = await db.q('select count(*)::int unread from notifications where user_id=$1 and not read', [u.id]);
    return { username: u.username, roles: u.roles, store: store ?? null, unread, subscription: (await activeSubscription(db.q, u.id)) ?? null };
  });
  app.get('/api/notifications', async req => {
    const u = await g.user(req);
    const rows = await db.q('select id,kind,data,read,created_at from notifications where user_id=$1 order by id desc limit 50', [u.id]);
    await db.q('update notifications set read=true where user_id=$1 and not read', [u.id]);
    return rows;
  });

  app.get('/api/favorites', async req => db.q(`${CARD} join favorites f on f.product_id=p.id where f.user_id=$1 and ${VISIBLE}`, [(await g.user(req)).id]));
  app.put<{ Params: { id: string } }>('/api/favorites/:id', async req => {
    const u = await g.user(req);
    const { on } = parse(z.object({ on: z.boolean() }), req.body);
    await db.q(on ? 'insert into favorites(user_id,product_id) select $1,id from products where id=$2 on conflict do nothing'
      : 'delete from favorites where user_id=$1 and product_id=$2', [u.id, id(req.params.id)]);
    return { ok: true };
  });

  const cart = (userId: number) => db.q(`select c.variant_id,c.quantity,v.label,v.stock,p.id product_id,p.title,
      coalesce(p.promo_price,p.price) price,s.name store_name,s.id store_id,s.shipping_fee,s.country,s.delivery_zones,
      (${VISIBLE} and v.active) available,
      (select url from product_images i where i.product_id=p.id order by position,id limit 1) image
    from cart_items c join product_variants v on v.id=c.variant_id join products p on p.id=v.product_id
    join stores s on s.id=p.store_id where c.user_id=$1 order by s.id,p.id`, [userId]);
  app.get('/api/cart', async req => cart((await g.user(req)).id));
  app.put('/api/cart', async req => {
    const u = await g.user(req);
    const b = parse(z.object({ variantId: z.number().int(), quantity: z.number().int().min(0).max(99) }), req.body);
    if (b.quantity === 0) await db.q('delete from cart_items where user_id=$1 and variant_id=$2', [u.id, b.variantId]);
    else {
      const [v] = await db.q(`select v.stock,s.owner_id from product_variants v join products p on p.id=v.product_id
        join stores s on s.id=p.store_id where v.id=$1 and v.active and ${VISIBLE}`, [b.variantId]);
      if (!v) fail(404, 'Article indisponible');
      if (v.owner_id === u.id) fail(409, "Vous ne pouvez pas acheter dans votre propre boutique");
      if (v.stock < b.quantity) fail(409, `Stock insuffisant (${v.stock})`);
      await db.q(`insert into cart_items values($1,$2,$3) on conflict(user_id,variant_id) do update set quantity=$3`, [u.id, b.variantId, b.quantity]);
    }
    return cart(u.id);
  });

  /** Tous les montants sont calculés ici ; le navigateur n'envoie que l'adresse. */
  app.post('/api/checkout', async req => {
    const u = await g.user(req);
    const { delivery, expected } = parse(z.object({ delivery: address, expected: z.number().nonnegative().optional(), acceptRules: z.literal(true, { message: 'Acceptez les règles d’achat pour commander' }) }), req.body);
    await sweep(ctx);
    return db.tx(async q => {
      // Une seule réservation à la fois : on libère la précédente restée sans paiement Pi.
      for (const old of await q(`select id from payments where user_id=$1 and purpose='order' and status='created' and pi_payment_id is null for update`, [u.id]))
        await releasePayment(q, old.id);
      const lines = await q(`select c.quantity,v.id variant_id,v.label,v.stock,p.id product_id,p.title,p.category_id,
          coalesce(p.promo_price,p.price) price,s.id store_id,s.owner_id,
          coalesce((select rate from commission_rules where store_id=s.id),
                   (select rate from commission_rules where category_id=p.category_id),
                   (select r.rate from commission_rules r join categories k on k.parent_id=r.category_id where k.id=p.category_id),
                   (select rate from commission_rules where store_id is null and category_id is null), 0) rate,
          (${VISIBLE} and v.active) available
        from cart_items c join product_variants v on v.id=c.variant_id join products p on p.id=v.product_id
        join stores s on s.id=p.store_id where c.user_id=$1 order by v.id for update of v`, [u.id]);
      if (!lines.length) fail(409, 'Votre panier est vide');
      for (const l of lines) {
        if (!l.available || l.owner_id === u.id) fail(409, `« ${l.title} » n'est plus disponible`);
        if (l.stock < l.quantity) fail(409, `Stock insuffisant pour « ${l.title} »`);
        await q('update product_variants set stock=stock-$2 where id=$1', [l.variant_id, l.quantity]);
      }
      // Un prix automatique a pu changer depuis l'affichage du panier : le client doit voir le nouveau montant avant de payer.
      if (expected !== undefined && Math.abs(lines.reduce((s, l) => s + Number(l.price) * l.quantity, 0) - expected) > 1e-6)
        fail(409, 'Le prix d’un article vient de changer. Vérifiez le nouveau total, puis validez à nouveau.');
      // Chaque boutique doit desservir l'adresse ; le tarif est celui de la zone trouvée.
      const fees = new Map<number, number>();
      for (const storeId of new Set<number>(lines.map(l => l.store_id))) {
        const [store] = await q('select name,country,shipping_fee,delivery_zones from stores where id=$1', [storeId]);
        const zone = findZone(zonesOf(store as any), delivery.country, delivery.city);
        if (!zone) fail(409, `La boutique « ${store.name} » ne livre pas à ${delivery.city}, ${delivery.country}`);
        fees.set(storeId, zone!.fee);
      }
      const [order] = await q(`insert into orders(buyer_id,total,address) values($1,1,$2) returning id`, [u.id, delivery]);
      for (const storeId of [...new Set(lines.map(l => l.store_id))]) {
        const [sub] = await q(`insert into sub_orders(order_id,store_id,items_total,shipping_fee)
          select $1,id,0,$3 from stores where id=$2 returning id`, [order.id, storeId, fees.get(storeId)]);
        for (const l of lines.filter(x => x.store_id === storeId))
          await q(`insert into order_items(sub_order_id,product_id,variant_id,title,variant_label,unit_price,quantity,commission_rate,commission)
            values($1,$2,$3,$4,$5,$6,$7,$8, round($6::numeric*$7::int*$8::numeric/100, 7))`,
            [sub.id, l.product_id, l.variant_id, l.title, l.label, l.price, l.quantity, l.rate]);
        await q(`update sub_orders set items_total=x.total, commission=x.fee from
          (select sum(unit_price*quantity) total, sum(commission) fee from order_items where sub_order_id=$1) x where id=$1`, [sub.id]);
      }
      const [{ total }] = await q(`update orders set total=(select sum(items_total+shipping_fee) from sub_orders where order_id=$1)
        where id=$1 returning total`, [order.id]);
      const [pay] = await q(`insert into payments(user_id,purpose,order_id,amount) values($1,'order',$2,$3) returning id`, [u.id, order.id, total]);
      return { orderId: order.id, ref: pay.id, amount: Number(total), memo: `${config.APP_NAME} - commande ${order.id}` };
    });
  });

  app.get('/api/orders', async req => db.q(`select o.id,o.total,o.status,o.created_at,
    (select json_agg(json_build_object('id',so.id,'store',s.name,'storeSlug',s.slug,'status',so.status,'tracking',so.tracking,'proof',so.shipping_proof,'signedAt',so.receipt_signed_at,
       'items',(select json_agg(json_build_object('productId',i.product_id,'title',i.title,'label',i.variant_label,'quantity',i.quantity,'price',i.unit_price,'rating',(select r.rating from reviews r where r.product_id=i.product_id and r.user_id=o.buyer_id))) from order_items i where i.sub_order_id=so.id)) order by so.id)
     from sub_orders so join stores s on s.id=so.store_id where so.order_id=o.id) parts
    from orders o where o.buyer_id=$1 and o.status<>'cancelled' order by o.id desc limit 100`, [(await g.user(req)).id]));

  const ownSub = async (q: typeof db.q, userId: number, subId: number) => (await q(
    `select so.* from sub_orders so join orders o on o.id=so.order_id where so.id=$1 and o.buyer_id=$2 for update of so`,
    [subId, userId]))[0] ?? fail(404, 'Commande introuvable');

  app.post<{ Params: { id: string } }>('/api/orders/parts/:id/received', async req => {
    const u = await g.user(req);
    parse(z.object({ signed: z.literal(true, { message: 'Cochez la case pour signer l’accusé de réception' }) }), req.body);
    await db.tx(async q => {
      const s = await ownSub(q, u.id, id(req.params.id));
      if (!['shipped', 'out_for_delivery'].includes(s.status)) fail(409, 'Cette livraison ne peut pas être confirmée');
      await q('update sub_orders set receipt_signed_at=now() where id=$1', [s.id]);
      await releaseFunds(q, s);
      await audit(q, u.id, 'order.receipt_signed', `sub_order:${s.id}`);
    });
    return { ok: true };
  });
  app.post<{ Params: { id: string } }>('/api/orders/parts/:id/dispute', async req => {
    const u = await g.user(req);
    const { reason } = parse(z.object({ reason: z.string().min(10).max(1000) }), req.body);
    await db.tx(async q => {
      const s = await ownSub(q, u.id, id(req.params.id));
      if (!['paid', 'preparing', 'shipped', 'out_for_delivery'].includes(s.status)) fail(409, 'Litige impossible à ce stade');
      await openDispute(q, s as any, u.id, reason);
    });
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>('/api/products/:id/reviews', async req => {
    const u = await g.user(req), pid = id(req.params.id);
    const b = parse(z.object({ rating: z.number().int().min(1).max(5), comment: z.string().max(1000).default('') }), req.body);
    await db.tx(async q => {
      const bought = await q(`select 1 from order_items i join sub_orders so on so.id=i.sub_order_id join orders o on o.id=so.order_id
        where i.product_id=$1 and o.buyer_id=$2 and so.status='delivered' limit 1`, [pid, u.id]);
      if (!bought.length) fail(403, 'Seul un achat livré permet de noter ce produit');
      await q(`insert into reviews(product_id,user_id,rating,comment) values($1,$2,$3,$4)
        on conflict(product_id,user_id) do update set rating=$3,comment=$4`, [pid, u.id, b.rating, b.comment]);
      await q(`update products set rating=x.a, rating_count=x.n from (select avg(rating) a,count(*) n from reviews where product_id=$1) x where id=$1`, [pid]);
    });
    return { ok: true };
  });
  app.post<{ Params: { id: string } }>('/api/products/:id/report', async req => {
    const u = await g.user(req);
    const { reason } = parse(z.object({ reason: z.string().min(5).max(1000) }), req.body);
    await db.q(`insert into reports(user_id,product_id,kind,reason) select $1,id,'report',$3 from products where id=$2`, [u.id, id(req.params.id), reason]);
    return { ok: true };
  });

}
