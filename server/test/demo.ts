/** Démonstration locale : application réelle + faux serveur Pi. Jamais utilisée en production. */
import { loadConfig } from '../src/config.ts';
import { connect, migrate } from '../src/db.ts';
import { buildApp } from '../src/app.ts';
import { createServer } from 'node:http';
import { APP_WALLET, fakePi } from './fake-pi.ts';

const url = process.env.DATABASE_URL ?? 'postgres://market:market@localhost:5432/market';
const pi = await fakePi();
const db = connect(url); await migrate(db);
const app = await buildApp(loadConfig({ NODE_ENV: 'development', DATABASE_URL: url, SESSION_SECRET: 'd'.repeat(40), PI_API_KEY: 'test-key', PI_API_BASE: pi.url, PI_HORIZON_URL: pi.url, APP_WALLET_ADDRESS: APP_WALLET }), db);
await app.listen({ port: 3000 });
createServer(async (req, res) => {
  const u = new URL(req.url!, 'http://x'), q = u.searchParams;
  const out = u.pathname === '/create' ? pi.create(q.get('user')!, Number(q.get('amount')), JSON.parse(q.get('meta')!)) : pi.sign(q.get('id')!);
  res.setHeader('access-control-allow-origin', '*'); res.end(out);
}).listen(3999);
console.log('prêt');
