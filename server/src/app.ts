import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import serve from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import type { Ctx } from './http.ts';
import { piClient } from './pi.ts';
import { publicRoutes } from './public.ts';
import { customerRoutes } from './customer.ts';
import { paymentRoutes } from './payments.ts';
import { merchantRoutes } from './merchant.ts';
import { adminRoutes } from './admin.ts';
import { translation } from './translate.ts';
import { chatRoutes } from './chat.ts';
import { disputeRoutes } from './disputes.ts';
import { identityRoutes } from './identity.ts';

export async function buildApp(config: Config, db: Db) {
  const app = Fastify({ logger: config.NODE_ENV === 'production', trustProxy: (_address: string, hop: number) => hop < 1, bodyLimit: 100_000 });
  const ctx: Ctx = { config, db, pi: piClient(config) };
  translation(app, ctx);
  // Désactivés par défaut : ils gênaient le SDK Pi dans Pi Browser. STRICT_HEADERS=1 les réactive.
  if (config.STRICT_HEADERS === '1') await app.register(helmet, {
    crossOriginEmbedderPolicy: false, crossOriginOpenerPolicy: false, crossOriginResourcePolicy: false, frameguard: false,
    contentSecurityPolicy: { useDefaults: false, directives: {
      'default-src': ["'self'"], 'script-src': ["'self'", 'https://sdk.minepi.com'], 'style-src': ["'self'", "'unsafe-inline'"],
      'img-src': ["'self'", 'data:', 'blob:', 'https:'], 'connect-src': ["'self'", 'https://*.minepi.com'],
      'frame-src': ['https://*.minepi.com', 'https://*.pinet.com'], 'frame-ancestors': ["'self'", 'https://*.minepi.com', 'https://*.pinet.com'],
    } },
  });
  await app.register(rateLimit, { max: config.NODE_ENV === 'test' ? 10_000 : 300, timeWindow: '1 minute' });
  app.setErrorHandler((e: any, req, reply) => {
    const status = e.statusCode ?? 500;
    if (status >= 500) req.log.error(e);
    // Les détails internes ne sortent jamais.
    reply.code(status).send({ error: status >= 500 && status !== 502 && status !== 503 ? 'Erreur interne' : e.message });
  });
  // Vérification du domaine demandée par le portail développeur Pi.
  if (config.PI_VALIDATION_KEY) app.get('/validation-key.txt', async (_req, reply) => reply.type('text/plain').send(config.PI_VALIDATION_KEY));
  app.get('/api/health', async () => { await db.q('select 1'); return { ok: true }; });
  // Diagnostic de connexion : le message est seulement journalisé avec l'adresse de la requête.
  app.get('/api/client-error', async (_req, reply) => reply.code(204).send());
  publicRoutes(app, ctx); customerRoutes(app, ctx); paymentRoutes(app, ctx); merchantRoutes(app, ctx); adminRoutes(app, ctx); disputeRoutes(app, ctx); chatRoutes(app, ctx); identityRoutes(app, ctx);

  const web = fileURLToPath(new URL('../../web/dist', import.meta.url));
  if (existsSync(web)) {
    await app.register(serve, { root: web });
    app.setNotFoundHandler((req, reply) => req.url.startsWith('/api/') ? reply.code(404).send({ error: 'Introuvable' }) : reply.sendFile('index.html'));
  }
  return app;
}
