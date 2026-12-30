import { randomBytes } from 'node:crypto';
import type { Config } from './config.ts';
import type { Db } from './db.ts';

/** Sans SESSION_SECRET fourni, on en crée un au hasard, partagé par tous les redémarrages. Il n'est jamais journalisé ni exposé par l'API. */
export async function ensureSessionSecret(config: Config, db: Db) {
  if (config.SESSION_SECRET) return;
  await db.q(`insert into platform_settings(key, value) values('session_secret', to_jsonb($1::text)) on conflict(key) do nothing`,
    [randomBytes(48).toString('base64url')]);
  const [row] = await db.q<{ secret: string }>(`select value #>> '{}' as secret from platform_settings where key='session_secret'`);
  config.SESSION_SECRET = row!.secret;
}
