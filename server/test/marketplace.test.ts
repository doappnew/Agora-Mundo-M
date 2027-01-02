import { flagLate } from '../src/rules.ts';
import { checkRate } from '../src/rate-alert.ts';
import { piPrices, reprice } from '../src/auto-price.ts';
import { setRateCache } from '../src/rate.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { connect, migrate, type Db } from '../src/db.ts';
import { buildApp } from '../src/app.ts';
import { APP_WALLET, fakePi } from './fake-pi.ts';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://market:market@localhost:5432/market_test';
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0xff, 0xd9]).toString('base64');
const delivery = { name: 'Awa', phone: '+22990000000', line: 'Rue 1', city: 'Cotonou', country: 'Bénin' };
let db: Db, app: Awaited<ReturnType<typeof buildApp>>, pi: Awaited<ReturnType<typeof fakePi>>;
const tokens: Record<string, string> = {};

async function call(who: string | null, method: any, path: string, body?: object) {
  const r = await app.inject({ method, url: path, payload: body, headers: who ? { authorization: `Bearer ${tokens[who]}` } : {} });
  return { status: r.statusCode, body: r.headers['content-type']?.toString().includes('json') ? r.json() : r.body };
}
const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); expect(r.status, `${a[1]} ${a[2]} ${JSON.stringify(r.body)}`).toBe(200); return r.body; };

async function payWithPi(who: string, intent: { ref: number; amount: number }) {
  const paymentId = pi.create(who, intent.amount, { ref: intent.ref });
  await ok(who, 'POST', '/api/payments/approve', { paymentId });
  const txid = pi.sign(paymentId);
  return { paymentId, txid, result: await ok(who, 'POST', '/api/payments/complete', { paymentId, txid }) };
}

async function openStore(who: string, slug: string) {
  await payWithPi(who, await ok(who, 'POST', '/api/merchant/subscribe', { acceptTerms: true }));
  for (const kind of ['pi_menu', 'pi_kyc']) await ok(who, 'PUT', `/api/merchant/identity/${kind}`, { data: jpeg });
  const store = await ok(who, 'PUT', '/api/merchant/store', { full_name: `Test ${who}`, pi_username: `@${who}`, identityConsent: true, charterAccepted: true, name: `Boutique ${slug}`, slug, country: 'Bénin', city: 'Cotonou', shipping_fee: 2, wallet_address: 'G' + 'C'.repeat(55) });
  expect((await call(null, 'GET', `/api/stores/${slug}`)).status).toBe(404); // invisible tant que non validée
  await ok('admin', 'POST', `/api/admin/stores/${store.id}`, { verification: 'verified' });
  return { ...store, verification: 'verified' };
}
async function publish(who: string, over: object = {}) {
  const { url: image } = await ok(who, 'POST', '/api/media', { data: jpeg });
  const [cat] = await ok(null, 'GET', '/api/categories');
  const { id } = await ok(who, 'POST', '/api/merchant/products', { title: 'Téléphone Étoile', category_id: cat.id, description: 'Un téléphone neuf avec deux ans de garantie.', price: 100, images: [image], variants: [{ label: 'Noir', stock: 3 }], ...over });
  await ok(who, 'POST', `/api/merchant/products/${id}/status`, { status: 'published' });
  return id as number;
}

beforeAll(async () => {
  db = connect(url);
  await db.q('drop schema public cascade').catch(() => {});
  await db.q('create schema if not exists public');
  await migrate(db);
  // La commission de départ est vérifiée, puis ramenée à 5 % pour les calculs de ce parcours.
  expect(Number((await db.q('select rate from commission_rules where category_id is null and store_id is null'))[0].rate)).toBe(7);
  await db.q('update commission_rules set rate=5 where category_id is null and store_id is null');
  pi = await fakePi();
  app = await buildApp(loadConfig({ NODE_ENV: 'test', DATABASE_URL: url, SESSION_SECRET: 'x'.repeat(40), PI_API_KEY: 'test-key', PI_API_BASE: pi.url, PI_HORIZON_URL: pi.url, APP_WALLET_ADDRESS: APP_WALLET }), db);
  for (const name of ['admin', 'awa', 'kofi', 'client']) tokens[name] = (await ok(null, 'POST', '/api/auth/pi', { accessToken: `test-token-${name}`, privacyVersion: 2 })).token;
  await db.q(`insert into user_roles select id,'super_admin' from users where username='admin'`);
});
afterAll(async () => { await app.close(); await pi.close(); await db.end(); });

describe('parcours complet', () => {
  let product: number, variant: number, part: number;

  it('refuse un jeton Pi invalide', async () => {
    expect((await call(null, 'POST', '/api/auth/pi', { accessToken: 'faux-jeton-123', privacyVersion: 2 })).status).toBe(401);
  });
  it('exige un abonnement payé avant de créer une boutique', async () => {
    expect((await call('awa', 'PUT', '/api/merchant/store', {})).status).toBe(402);
    await openStore('awa', 'chez-awa');
    expect((await ok('awa', 'GET', '/api/me')).roles).toContain('merchant');
  });
  it('fait payer l’inscription marchand une seule fois, valable à vie', async () => {
    expect((await call('awa', 'POST', '/api/merchant/subscribe', { acceptTerms: true })).status).toBe(409);
    expect(new Date((await ok('awa', 'GET', '/api/me')).subscription.ends_at).getUTCFullYear()).toBeGreaterThan(9000);
  });
  it('exige l’acceptation de la politique de confidentialité', async () => {
    expect((await call(null, 'POST', '/api/auth/pi', { accessToken: 'test-token-zoe' })).status).toBe(400);
  });
  it('publie un produit que le client découvre, sans accents', async () => {
    product = await publish('awa');
    const found = await ok(null, 'GET', '/api/products?q=telephone+etoile');
    expect(found.items).toHaveLength(1);
    variant = found.items[0].only_variant;
  });
  it('isole les boutiques', async () => {
    await openStore('kofi', 'chez-kofi');
    expect(await ok('kofi', 'GET', '/api/merchant/products')).toEqual([]);
    expect((await call('kofi', 'POST', `/api/merchant/products/${product}/status`, { status: 'archived' })).status).toBe(404);
    const cat = (await ok(null, 'GET', '/api/categories'))[0].id;
    expect((await call('kofi', 'PUT', `/api/merchant/products/${product}`, { title: 'Volé', category_id: cat, price: 1, variants: [{ label: '', stock: 1 }] })).status).toBe(404);
  });
  it('interdit l’administration aux utilisateurs ordinaires', async () => {
    for (const path of ['/api/admin/dashboard', '/api/admin/payouts', '/api/admin/audit']) expect((await call('awa', 'GET', path)).status).toBe(403);
    expect((await call(null, 'GET', '/api/admin/users')).status).toBe(401);
  });
  it('calcule le montant côté serveur et ne marque payé qu’après vérification', async () => {
    await ok('client', 'PUT', '/api/cart', { variantId: variant, quantity: 1 });
    const intent = await ok('client', 'POST', '/api/checkout', { acceptRules: true, delivery, amount: 0.001 });
    expect(intent.amount).toBe(102);
    const cheat = pi.create('client', 1, { ref: intent.ref });
    expect((await call('client', 'POST', '/api/payments/approve', { paymentId: cheat })).status).toBe(409);
    const paymentId = pi.create('client', 102, { ref: intent.ref });
    expect((await call('kofi', 'POST', '/api/payments/approve', { paymentId })).status).toBe(403);
    await ok('client', 'POST', '/api/payments/approve', { paymentId });
    expect((await call('client', 'POST', '/api/payments/complete', { paymentId, txid: 'inventé' })).status).toBe(502);
    expect((await ok('client', 'GET', '/api/orders'))[0].status).toBe('pending_payment');
    const txid = pi.sign(paymentId);
    await Promise.all([1, 2].map(() => ok('client', 'POST', '/api/payments/complete', { paymentId, txid })));
    const [order] = await ok('client', 'GET', '/api/orders');
    expect(order.status).toBe('paid');
    part = order.parts[0].id;
  });
  it('enregistre la commission de 5 % une seule fois', async () => {
    const { balance } = await ok('awa', 'GET', '/api/merchant/finance');
    expect(Number(balance.pending)).toBe(97); // 100 + 2 de livraison − 5 de commission
    expect(Number(balance.commissions)).toBe(5);
    expect(Number(balance.available)).toBe(0);
  });
  it('rend le registre impossible à modifier', async () => {
    await expect(db.q('update ledger_entries set amount=0')).rejects.toThrow(/append-only/);
    await expect(db.q('delete from audit_logs')).rejects.toThrow(/append-only/);
  });
  it('libère les fonds à la réception et autorise l’avis', async () => {
    expect((await call('client', 'POST', `/api/products/${product}/reviews`, { rating: 5 })).status).toBe(403);
    expect((await call('kofi', 'POST', `/api/merchant/orders/${part}/status`, { status: 'preparing' })).status).toBe(404);
    await ok('awa', 'POST', `/api/merchant/orders/${part}/status`, { status: 'preparing' });
    await ok('awa', 'POST', `/api/merchant/orders/${part}/status`, { status: 'shipped', tracking: 'BJ123' });
    expect((await call('client', 'POST', `/api/orders/parts/${part}/received`, {})).status).toBe(400); // sans signature
    expect((await call('kofi', 'POST', `/api/orders/parts/${part}/received`, { signed: true })).status).toBe(404); // pas l'acheteur
    expect(Number((await ok('awa', 'GET', '/api/merchant/finance')).balance.available)).toBe(0);
    await ok('client', 'POST', `/api/orders/parts/${part}/received`, { signed: true });
    expect((await ok('client', 'GET', '/api/orders'))[0].parts[0].signedAt).toBeTruthy();
    expect((await call('client', 'POST', `/api/orders/parts/${part}/received`, { signed: true })).status).toBe(409);
    await ok('client', 'POST', `/api/products/${product}/reviews`, { rating: 5, comment: 'Parfait' });
    expect(Number((await ok('awa', 'GET', '/api/merchant/finance')).balance.available)).toBe(97);
  });
  it('n’enregistre un reversement que prouvé par la blockchain', async () => {
    const [store] = (await ok('admin', 'GET', '/api/admin/payouts')).due;
    const wrong = pi.transfer(APP_WALLET, 'G' + 'D'.repeat(55), 97);
    expect((await call('admin', 'POST', '/api/admin/payouts', { storeId: store.id, amount: 97, txid: wrong })).status).toBe(422);
    const txid = pi.transfer(APP_WALLET, store.wallet_address, 97);
    await ok('admin', 'POST', '/api/admin/payouts', { storeId: store.id, amount: 97, txid });
    expect((await call('admin', 'POST', '/api/admin/payouts', { storeId: store.id, amount: 97, txid })).status).toBe(409);
    expect(Number((await ok('awa', 'GET', '/api/merchant/finance')).balance.available)).toBe(0);
    expect(Number((await ok('admin', 'GET', '/api/admin/dashboard')).commissions)).toBe(5);
  });
  it('rend le stock quand le paiement est annulé', async () => {
    const stock = async () => (await ok(null, 'GET', `/api/products/${product}`)).variants[0].stock;
    await ok('client', 'PUT', '/api/cart', { variantId: variant, quantity: 2 });
    const intent = await ok('client', 'POST', '/api/checkout', { acceptRules: true, delivery });
    expect(await stock()).toBe(0);
    const paymentId = pi.create('client', intent.amount, { ref: intent.ref });
    await ok('client', 'POST', '/api/payments/approve', { paymentId });
    await ok('client', 'POST', '/api/payments/resolve', { paymentId });
    expect(await stock()).toBe(2);
  });
  it('divise une commande entre deux boutiques et rembourse après litige', async () => {
    const other = await publish('kofi', { title: 'Sandales cuir', price: 10, variants: [{ label: '42', stock: 5 }] });
    const v = (await ok(null, 'GET', `/api/products/${other}`)).variants[0].id;
    await ok('client', 'PUT', '/api/cart', { variantId: v, quantity: 2 });
    await ok('client', 'PUT', '/api/cart', { variantId: variant, quantity: 1 });
    await payWithPi('client', await ok('client', 'POST', '/api/checkout', { acceptRules: true, delivery }));
    const [order] = await ok('client', 'GET', '/api/orders');
    expect(order.parts).toHaveLength(2);
    expect((await ok('kofi', 'GET', '/api/merchant/orders'))).toHaveLength(1);
    const kofiPart = order.parts.find((p: any) => p.storeSlug === 'chez-kofi').id;
    await ok('client', 'POST', `/api/orders/parts/${kofiPart}/dispute`, { reason: 'Jamais expédié depuis une semaine' });
    const report = (await ok('admin', 'GET', '/api/admin/reports')).find((r: any) => r.status === 'open');
    const txid = pi.transfer(APP_WALLET, 'G' + 'B'.repeat(55), 22);
    await ok('admin', 'POST', `/api/admin/reports/${report.id}`, { outcome: 'refunded', note: 'Remboursé au client', txid });
    expect(Number((await ok('kofi', 'GET', '/api/merchant/finance')).balance.pending)).toBe(0);
  });
  it('ne livre que dans les zones du vendeur, au tarif de la zone', async () => {
    const [s] = await db.q('select id from stores order by id limit 1');
    await db.q(`update stores set delivery_zones=$2::jsonb where id=$1`, [s.id, JSON.stringify([{ country: 'Côte d’Ivoire', city: '', fee: 3, delay: '' }, { country: 'Côte d’Ivoire', city: 'Abidjan', fee: 1, delay: '' }])]);
    const [v] = await db.q(`select v.id from product_variants v join products p on p.id=v.product_id where p.store_id=$1 and v.stock>0 and p.status='published' limit 1`, [s.id]);
    await ok('client', 'PUT', '/api/cart', { variantId: Number(v.id), quantity: 1 });
    const refused = await call('client', 'POST', '/api/checkout', { acceptRules: true, delivery });
    expect(refused.status).toBe(409);
    const accepted = await ok('client', 'POST', '/api/checkout', { acceptRules: true, delivery: { ...delivery, country: "cote d'ivoire", city: 'abidjan' } });
    const [part] = await db.q('select shipping_fee from sub_orders where order_id=$1', [accepted.orderId]);
    expect(Number(part.shipping_fee)).toBe(1);
    await db.q(`update stores set delivery_zones='[]' where id=$1`, [s.id]);
  });

  it('met en litige une commande non expédiée sous 7 jours, avec un dossier réservé aux parties', async () => {
    const [v] = await db.q(`select v.id from product_variants v join products p on p.id=v.product_id join stores s on s.id=p.store_id where v.stock>0 and p.status='published' and s.status='active' and s.verification='verified' limit 1`);
    await ok('client', 'PUT', '/api/cart', { variantId: Number(v.id), quantity: 1 });
    expect((await call('client', 'POST', '/api/checkout', { delivery })).status).toBe(400); // règles non acceptées
    const intent = await ok('client', 'POST', '/api/checkout', { acceptRules: true, delivery });
    await payWithPi('client', intent);
    await db.q(`update orders set paid_at=now()-interval '8 days' where id=$1`, [intent.orderId]);
    await db.tx(flagLate);
    const [part] = await db.q('select id,status from sub_orders where order_id=$1', [intent.orderId]);
    expect(part.status).toBe('disputed');
    await ok('client', 'POST', `/api/disputes/${part.id}`, { body: 'Rien reçu' });
    expect((await ok('admin', 'GET', `/api/disputes/${part.id}`)).messages).toHaveLength(1);
    const outsider = (await db.q(`select 1 from stores s join users u on u.id=s.owner_id join sub_orders so on so.store_id=s.id where so.id=$1 and u.username='kofi'`, [part.id])).length ? 'awa' : 'kofi';
    expect((await call(outsider, 'GET', `/api/disputes/${part.id}`)).status).toBe(404);
  });

  it('tient une discussion en direct avec accusés de lecture, réservée aux deux parties', async () => {
    await ok('client', 'POST', '/api/messages/chez-awa', { body: 'Bonjour' });
    expect((await ok('awa', 'POST', '/api/ping')).unread).toBeGreaterThan(0);
    const [conv] = await ok('awa', 'GET', '/api/merchant/messages');
    expect(conv.unread).toBeGreaterThan(0);
    const seller = await ok('awa', 'GET', `/api/merchant/messages/${conv.customer_id}`);
    expect(seller.peer.online).toBe(true);
    await ok('awa', 'POST', `/api/merchant/messages/${conv.customer_id}`, { body: 'Bienvenue' });
    const buyer = await ok('client', 'GET', '/api/messages/chez-awa');
    expect(buyer.messages.map((m: any) => [m.body, m.read])).toEqual(expect.arrayContaining([['Bonjour', true]]));
    expect(buyer.messages.at(-1).body).toBe('Bienvenue');
    expect((await call('client', 'POST', '/api/messages/chez-awa', {})).status).toBe(400);
    const { url: other } = await ok('awa', 'POST', '/api/media', { data: jpeg });
    expect((await call('client', 'POST', '/api/messages/chez-awa', { photo: other })).status).toBe(403);
    expect((await call('kofi', 'GET', `/api/merchant/messages/${conv.customer_id}`)).status).toBeGreaterThanOrEqual(400);
  });

  it('ouvre une assistance privée entre un utilisateur et l’équipe', async () => {
    await ok('client', 'POST', '/api/support', { body: 'Plainte : colis abîmé' });
    const [c] = await ok('admin', 'GET', '/api/admin/support');
    expect(c.unread).toBe(1);
    expect((await ok('admin', 'POST', '/api/ping')).unread).toBeGreaterThan(0);
    await ok('admin', 'GET', `/api/admin/support/${c.customer_id}`);
    await ok('admin', 'POST', `/api/admin/support/${c.customer_id}`, { body: 'Nous regardons.' });
    expect((await ok('client', 'GET', '/api/support')).messages.map((m: any) => m.body)).toEqual(['Plainte : colis abîmé', 'Nous regardons.']);
    expect((await ok('kofi', 'GET', '/api/support')).messages).toEqual([]);
    expect((await call('kofi', 'GET', '/api/admin/support')).status).toBe(403);
    expect((await call('kofi', 'GET', `/api/admin/support/${c.customer_id}`)).status).toBe(403);
  });

  it('montre les textes des vendeurs dans la langue choisie, sans toucher à l’original', async () => {
    const [p] = await db.q('select id,title from products where id=$1', [product]);
    await db.q('insert into translations(hash,en) values(md5($1),$2) on conflict do nothing', [p.title, 'Star Phone']);
    const en = await app.inject({ method: 'GET', url: `/api/products/${p.id}`, headers: { 'x-lang': 'en' } });
    expect(en.json().title).toBe('Star Phone');
    expect((await ok(null, 'GET', `/api/products/${p.id}`)).title).toBe(p.title);
  });

  it('prévient les vendeurs quand le cours de Pi bouge de 10 % ou plus', async () => {
    const received = async (who: string) => (await db.q(`select n.data from notifications n join users u on u.id=n.user_id where u.username=$1 and n.kind='pi_rate' order by n.id`, [who])).map((n: any) => n.data);
    expect(await checkRate(db, 0.06)).toBeNull(); // premier cours : simple point de départ
    expect(await checkRate(db, 0.064)).toBeNull(); // +6,7 %
    expect((await ok('awa', 'GET', '/api/merchant/rate-alert')).alert).toBeNull();
    expect(await checkRate(db, 0.07)).toMatchObject({ from: 0.06, to: 0.07 });
    expect(await checkRate(db, 0.071)).toBeNull(); // pas de répétition
    expect(await received('awa')).toEqual([{ from: 0.06, to: 0.07 }]);
    expect(await received('client')).toEqual([]);
    expect((await ok('awa', 'GET', '/api/merchant/rate-alert')).alert).toMatchObject({ from: 0.06, to: 0.07, products: 1 });
    await db.q('update products set updated_at=now() where id=$1', [product]);
    expect((await ok('awa', 'GET', '/api/merchant/rate-alert')).alert).toBeNull(); // prix revus
    expect(await checkRate(db, 0.063)).toMatchObject({ from: 0.07, to: 0.063 }); // baisse de 10 % pile
    expect((await call('client', 'GET', '/api/merchant/rate-alert')).status).not.toBe(200);
  });

  it('fait suivre le marché aux prix automatiques, sans toucher aux commandes ni aux prix fixes', async () => {
    const at = (xof: number) => { const r = { usd: xof / 600, eur: xof / 655.957, xof, source: 'test', at: '' }; setRateCache(r); return r; };
    const mine = async (pid: number) => (await ok('kofi', 'GET', '/api/merchant/products')).find((p: any) => p.id === pid);
    at(2500);
    const auto = await publish('kofi', { title: 'Article automatique', price: undefined, auto_price: true, fiat_currency: 'xof', fiat_price: 5000, fiat_promo: 4000 });
    const fixed = await publish('kofi', { title: 'Article fixe', price: 2 });
    expect(await mine(auto)).toMatchObject({ price: '2.0000000', promo_price: '1.6000000', auto_price: true });
    const shown = await ok(null, 'GET', `/api/products/${auto}`);
    expect(JSON.stringify(shown)).not.toMatch(/fiat|auto_/); // la devise reste chez le vendeur

    await reprice(db, at(2540)); // +1,6 % : rien
    expect((await mine(auto)).price).toBe('2.0000000');
    // Panier affiché à 1,6 Pi, puis le cours bouge : l'ancien total est refusé, le nouveau accepté, puis figé.
    await db.q('delete from cart_items');
    const delivery2 = { ...delivery };
    await ok('client', 'PUT', '/api/cart', { variantId: shown.variants[0].id, quantity: 1 });
    await reprice(db, at(3125)); // +25 %
    expect(await mine(auto)).toMatchObject({ price: '1.6000000', promo_price: '1.2800000' });
    expect((await call('client', 'POST', '/api/checkout', { acceptRules: true, delivery: delivery2, expected: 1.6 })).status).toBe(409);
    const intent = await ok('client', 'POST', '/api/checkout', { acceptRules: true, delivery: delivery2, expected: 1.28 });
    await reprice(db, at(2500)); // −20 %
    expect((await mine(auto)).promo_price).toBe('1.6000000');
    const [order] = await db.q('select total from orders where id=$1', [intent.orderId]);
    expect(Number(order.total)).toBe(intent.amount);

    await reprice(db, at(5000)); // ×2 d'un coup : gel et alerte unique
    await reprice(db, at(5000));
    expect(await mine(auto)).toMatchObject({ price: '2.0000000', auto_held: true });
    expect((await ok('kofi', 'GET', '/api/merchant/rate-alert')).held).toBe(1);
    expect(await db.q(`select 1 from notifications n join users u on u.id=n.user_id where u.username='kofi' and n.kind='pi_rate_hold'`)).toHaveLength(1);
    expect(await ok('kofi', 'POST', '/api/merchant/products/apply-rate', {})).toEqual({ changed: 1 });
    expect(await mine(auto)).toMatchObject({ price: '1.0000000', promo_price: '0.8000000', auto_held: false });
    expect((await mine(fixed)).price).toBe('2.0000000');
    expect((await call('kofi', 'POST', '/api/merchant/products', { title: 'Sans prix', category_id: 1, auto_price: true, variants: [{ label: '', stock: 1 }] })).status).toBe(400);
    expect(piPrices(1000.01, 1000, 1)).toEqual({ price: 1000.01, promo_price: 1000 });
    expect(piPrices(5000.001, 5000, 1)).toEqual({ price: 5000.001, promo_price: 5000 });
  });

  it('exige un dossier d’identité, réservé à l’administration', async () => {
    tokens.ines = (await ok(null, 'POST', '/api/auth/pi', { accessToken: 'test-token-ines', privacyVersion: 2 })).token;
    await payWithPi('ines', await ok('ines', 'POST', '/api/merchant/subscribe', { acceptTerms: true }));
    const form = { charterAccepted: true, name: 'Boutique Ines', slug: 'chez-ines', country: 'Bénin', city: 'Cotonou', shipping_fee: 1 };
    expect((await call('ines', 'PUT', '/api/merchant/store', { ...form, full_name: 'Ines Test', pi_username: 'ines', identityConsent: true })).status).toBe(400);
    for (const kind of ['pi_menu', 'pi_kyc']) await ok('ines', 'PUT', `/api/merchant/identity/${kind}`, { data: jpeg });
    expect((await call('ines', 'PUT', '/api/merchant/identity/pi_menu', { data: Buffer.from('pas une image').toString('base64') })).status).toBe(415);
    expect((await call('ines', 'PUT', '/api/merchant/store', { ...form, full_name: 'Ines Test', pi_username: 'ines' })).status).toBe(400); // sans accord
    const store = await ok('ines', 'PUT', '/api/merchant/store', { ...form, full_name: 'Ines Test', pi_username: 'ines', identityConsent: true });
    const uid = store.owner_id;
    for (const who of ['ines', 'client', 'awa', null]) expect([401, 403]).toContain((await call(who, 'GET', `/api/admin/identity/${uid}/pi_menu`)).status);
    expect((await ok('admin', 'GET', `/api/admin/identity/${uid}/pi_menu`)).image).toMatch(/^data:image\/jpeg/);
    expect(await db.q(`select 1 from audit_logs where action='identity.viewed'`)).toHaveLength(1);
    expect(JSON.stringify(await ok('ines', 'GET', '/api/merchant/identity'))).not.toContain('base64');
    await db.q('delete from identity_files where user_id=$1 and kind=$2', [uid, 'pi_kyc']);
    expect((await call('admin', 'POST', `/api/admin/stores/${store.id}`, { verification: 'verified' })).status).toBe(409);
    await ok('ines', 'PUT', '/api/merchant/identity/pi_kyc', { data: jpeg });
    await ok('admin', 'POST', `/api/admin/stores/${store.id}`, { verification: 'verified' });
    expect((await call('ines', 'PUT', '/api/merchant/identity/pi_menu', { data: jpeg })).status).toBe(409); // dossier contrôlé : figé
    expect(JSON.stringify(await ok(null, 'GET', '/api/stores/chez-ines'))).not.toContain('Ines Test');
  });

  it('fait refuser par la base tout crédit sans accusé signé', async () => {
    const [s] = await db.q(`select id,store_id from sub_orders where receipt_signed_at is null and released_by is null and status not in ('cancelled') limit 1`);
    const credit = (kind: string) => db.q(`insert into ledger_entries(account,store_id,kind,amount,sub_order_id) values('merchant_available',$1,$2,5,$3)`, [s.store_id, kind, s.id]);
    await expect(credit('release')).rejects.toThrow(/accuse/);
    await expect(credit('adjustment')).rejects.toThrow(/interdit/);
    const [done] = await db.q('select id from sub_orders where receipt_signed_at is not null limit 1');
    await expect(db.q('update sub_orders set receipt_signed_at=null where id=$1', [done.id])).rejects.toThrow(/non modifiable/);
    await expect(db.q('update sub_orders set receipt_signed_at=now() where id=$1 and status=$2', [s.id, (await db.q('select status from sub_orders where id=$1', [s.id]))[0].status])).rejects.toThrow(/non modifiable/);
  });
  it('ne laisse payer un vendeur par décision que si la commande a été expédiée', async () => {
    const late = (await ok('admin', 'GET', '/api/admin/reports')).find((r: any) => r.status === 'open' && r.kind === 'dispute' && r.reason.startsWith('Non expédié'));
    expect((await call('admin', 'POST', `/api/admin/reports/${late.id}`, { outcome: 'delivered', note: 'test' })).status).toBe(409);
    await db.q(`update sub_orders set tracking='BJ999' where id=$1`, [late.sub_order_id]);
    await ok('admin', 'POST', `/api/admin/reports/${late.id}`, { outcome: 'delivered', note: 'Preuve de livraison vue' });
    const [s] = await db.q('select receipt_signed_at,released_by from sub_orders where id=$1', [late.sub_order_id]);
    expect([s.receipt_signed_at, !!s.released_by]).toEqual([null, true]);
  });
  it('fait progresser un vendeur sans jamais limiter ses commandes', async () => {
    tokens.noe = (await ok(null, 'POST', '/api/auth/pi', { accessToken: 'test-token-noe', privacyVersion: 2 })).token;
    const shop = await openStore('noe', 'chez-noe');
    const pid = await publish('noe', { title: 'Panier tressé', price: 1, variants: [{ label: '', stock: 500 }] });
    const v = (await ok(null, 'GET', `/api/products/${pid}`)).variants[0].id;
    const buy = async (who: string) => { await ok(who, 'PUT', '/api/cart', { variantId: v, quantity: 1 }); return call(who, 'POST', '/api/checkout', { acceptRules: true, delivery }); };
    const buyers = Array.from({ length: 7 }, (_, i) => `acheteur${i}`);
    for (const b of buyers) tokens[b] = (await ok(null, 'POST', '/api/auth/pi', { accessToken: `test-token-${b}`, privacyVersion: 2 })).token;
    // Un nouveau vendeur reçoit autant de commandes qu'il a de clients.
    const tries = await Promise.all(buyers.map(buy));
    expect(tries.filter(r => r.status === 200)).toHaveLength(7);
    expect(await ok('noe', 'GET', '/api/merchant/level')).toMatchObject({ level: 'new', open: 7, clients: 0 });
    for (const [i, r] of tries.entries()) if (r.status === 200) {
      await payWithPi(buyers[i]!, r.body);
      const sub = (await ok(buyers[i]!, 'GET', '/api/orders'))[0].parts[0].id;
      await ok('noe', 'POST', `/api/merchant/orders/${sub}/status`, { status: 'preparing' });
      await ok('noe', 'POST', `/api/merchant/orders/${sub}/status`, { status: 'shipped', tracking: 'BJ1234' });
      await ok(buyers[i]!, 'POST', `/api/orders/parts/${sub}/received`, { signed: true });
      await ok(buyers[i]!, 'POST', `/api/products/${pid}/reviews`, { rating: 5 });
    }
    expect(await ok('noe', 'GET', '/api/merchant/level')).toMatchObject({ level: 'confirmed', open: 0, clients: 7, rating: 5 });
    expect(await ok(null, 'GET', '/api/stores/chez-noe')).toMatchObject({ level: 'confirmed', clients: 7 });
    await db.q('update reviews set rating=2 where product_id=$1', [pid]);
    expect((await ok('noe', 'GET', '/api/merchant/level')).level).toBe('new'); // de mauvaises notes font redescendre
    expect(shop.id).toBeTruthy();
  });

  it('masque la boutique si l’accès marchand prend fin, sans bloquer les commandes', async () => {
    await db.q(`update subscriptions set starts_at=now()-interval '2 month', ends_at=now()-interval '1 day' where user_id=(select id from users where username='awa')`);
    expect((await ok(null, 'GET', '/api/products?store=chez-awa')).items).toEqual([]);
    expect((await ok('awa', 'GET', '/api/merchant/orders')).length).toBeGreaterThan(0);
    expect(await ok('awa', 'GET', '/api/merchant/products')).toHaveLength(1);
  });
  it('refuse un faux serveur Pi en production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', DATABASE_URL: url, SESSION_SECRET: 'x'.repeat(40), PI_API_KEY: 'k', PI_API_BASE: pi.url })).toThrow();
  });
});
