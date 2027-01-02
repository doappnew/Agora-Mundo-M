import { afterAll, beforeAll, expect, it } from 'vitest';
import { Keypair } from '@stellar/stellar-sdk';
import { loadConfig } from '../src/config.ts';
import { connect, migrate, type Db } from '../src/db.ts';
import { adoptWallet, describeWalletEnv, payoutKey, remindReceipts, runPayouts } from '../src/payouts.ts';
import { piClient } from '../src/pi.ts';
import { balances, releaseFunds } from '../src/finance.ts';
import { fakePi } from './fake-pi.ts';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://market:market@localhost:5432/market_test';
const wallet = Keypair.random();
let db: Db, pi: Awaited<ReturnType<typeof fakePi>>, ctx: any, store: number, part: number;

beforeAll(async () => {
  db = connect(url);
  await db.q('drop schema public cascade').catch(() => {});
  await db.q('create schema if not exists public');
  await migrate(db);
  pi = await fakePi();
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: url, SESSION_SECRET: 'x'.repeat(40), PI_API_KEY: 'test-key', PI_API_BASE: pi.url, PI_HORIZON_URL: pi.url, APP_WALLET_ADDRESS: Keypair.random().publicKey(), APP_OUTGOING_ADDRESS: wallet.publicKey(), APP_WALLET_SEED: wallet.secret() });
  ctx = { config, db, pi: piClient(config) };
  const [seller] = await db.q(`insert into users(pi_uid,username) values('uid-vendeur','vendeur') returning id`);
  const [buyer] = await db.q(`insert into users(pi_uid,username) values('uid-acheteur','acheteur') returning id`);
  [{ id: store }] = await db.q(`insert into stores(owner_id,name,slug,country,city) values($1,'Boutique','boutique','Bénin','Cotonou') returning id`, [seller.id]);
  const [order] = await db.q(`insert into orders(buyer_id,total,status,address) values($1,102,'paid','{}') returning id`, [buyer.id]);
  [{ id: part }] = await db.q(`insert into sub_orders(order_id,store_id,items_total,shipping_fee,commission,status) values($1,$2,100,2,5,'out_for_delivery') returning id`, [order.id, store]);
  await db.q(`insert into ledger_entries(account,store_id,kind,amount,sub_order_id) values('merchant_pending',$1,'sale',102,$2),('merchant_pending',$1,'commission',-5,$2)`, [store, part]);
});
afterAll(async () => { await pi.close(); await db.end(); });

const balance = () => balances(db.q, store);

it('ne débloque jamais l’argent sans l’accusé de l’acheteur, même après des mois', async () => {
  await remindReceipts(ctx);
  expect(await db.q(`select 1 from notifications where kind like 'receipt_%'`)).toEqual([]);
  await db.q(`update sub_orders set status_at=now() - interval '300 days' where id=$1`, [part]);
  await remindReceipts(ctx); await remindReceipts(ctx);
  expect(Number((await balance()).available)).toBe(0);
  expect((await db.q('select status from sub_orders where id=$1', [part]))[0].status).toBe('out_for_delivery');
  expect(await db.q(`select 1 from notifications where kind='receipt_reminder'`)).toHaveLength(1); // un rappel, pas deux
  expect((await db.q('select receipt_escalated_at from sub_orders where id=$1', [part]))[0].receipt_escalated_at).toBeTruthy();
  await expect(db.tx(q => releaseFunds(q, { id: part, store_id: store }))).rejects.toThrow(/accuse/); // la base bloque aussi
  await db.q('update sub_orders set receipt_signed_at=now() where id=$1', [part]);
  await db.tx(q => releaseFunds(q, { id: part, store_id: store }));
  expect(Number((await balance()).available)).toBe(97);
});
it('reverse une seule fois le net au marchand', async () => {
  await Promise.all([runPayouts(ctx), runPayouts(ctx)]);
  await runPayouts(ctx);
  const sent = pi.transfers();
  expect(sent).toHaveLength(1);
  expect(Number(sent[0].amount)).toBe(97);
  const b = await balance();
  expect([Number(b.available), Number(b.paid_out)]).toEqual([0, 97]);
  expect((await db.q('select state from a2u_payouts'))).toEqual([{ state: 'done' }]);
});
it('refuse une clé qui ne correspond pas au portefeuille', () => {
  expect(payoutKey(Keypair.random().secret(), wallet.publicKey())).toBeNull();
  expect(payoutKey('', wallet.publicKey())).toBeNull();
});
it('déduit l’adresse publique sans jamais journaliser la clé', () => {
  const config = { APP_WALLET_SEED: wallet.secret(), APP_WALLET_ADDRESS: '' }, logs: string[] = [];
  adoptWallet(config, m => logs.push(m));
  expect(config.APP_WALLET_ADDRESS).toBe(wallet.publicKey());
  expect(logs.join()).toContain(wallet.publicKey());
  expect(logs.join()).not.toContain(wallet.secret());
});
it('indique le nom de la variable contenant la clé, jamais la clé', () => {
  const s = wallet.secret(), text = describeWalletEnv({ 'WALLET SEED ': s, [s]: 'x', AUTRE: 'y' });
  expect(text).toContain('"WALLET SEED "');
  expect(text).not.toContain(s);
});
