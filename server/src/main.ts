import { loadConfig } from './config.ts';
import { connect, migrate } from './db.ts';
import { buildApp } from './app.ts';
import { ensureSessionSecret } from './session-secret.ts';
import { adoptWallet, describeWalletEnv, startJobs } from './payouts.ts';
import { piClient } from './pi.ts';
import { startRateWatch } from './rate-alert.ts';

const config = loadConfig();
const db = connect(config.DATABASE_URL);
await migrate(db);
await ensureSessionSecret(config, db);
const app = await buildApp(config, db);
app.log.warn(describeWalletEnv(process.env));
adoptWallet(config, m => app.log.warn(m));
await app.listen({ port: config.PORT, host: '0.0.0.0' });
// Seul le message est journalisé : jamais de clé ni de jeton.
startJobs({ config, db, pi: piClient(config) }, e => app.log.warn(`tâche de fond : ${(e as Error).message}`));
startRateWatch(db, m => app.log.warn(`cours de Pi : ${m}`));
