import { z } from 'zod';
const env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string(),
  // Facultatif : s'il est absent, le serveur en génère un et le garde en base (voir session-secret.ts).
  SESSION_SECRET: z.preprocess(v => v || undefined, z.string().min(32).optional()),
  PI_API_KEY: z.string().min(1),
  PI_API_BASE: z.string().url().default('https://api.minepi.com'),
  PI_HORIZON_URL: z.string().url().default('https://api.mainnet.minepi.com'),
  APP_WALLET_ADDRESS: z.string().default(''),
  // Portefeuille de sortie (reversements), s'il diffère de celui qui reçoit les paiements.
  APP_OUTGOING_ADDRESS: z.string().default(''),
  PI_VALIDATION_KEY: z.string().default(''),
  APP_WALLET_SEED: z.string().default(''),
  STRICT_HEADERS: z.string().default(''),
  APP_NAME: z.string().default('Agora Mundo'),
});
export type Config = z.infer<typeof env>;
export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const c = env.parse({ ...source, APP_WALLET_ADDRESS: source.APP_WALLET_ADDRESS || source.APP_WALLET_ADRESS });
  // En production, seules les adresses officielles de Pi sont acceptées : aucun faux serveur de paiement.
  if (c.NODE_ENV === 'production') {
    if (c.PI_API_BASE !== 'https://api.minepi.com') throw new Error('PI_API_BASE non officiel');
    if (!/^https:\/\/api\.(testnet|mainnet)\.minepi\.com$/.test(c.PI_HORIZON_URL)) throw new Error('PI_HORIZON_URL non officiel');
  }
  return c;
}
