import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Q } from './db.ts';
import { audit, fail, guards, id, parse, requireSubscription, type Ctx } from './http.ts';

export const IDENTITY_KINDS = ['pi_menu', 'pi_kyc'] as const;
const kind = z.enum(IDENTITY_KINDS);

/** Le type est déduit du contenu, jamais de ce qu'annonce le client. */
export const imageMime = (bytes: Buffer) => bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'image/jpeg'
  : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
  : bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : fail(415, 'Image JPEG, PNG ou WebP uniquement');

export async function identityComplete(q: Q, userId: number) {
  const [r] = await q(`select exists(select 1 from seller_identity where user_id=$1 and pi_username<>'') named, (select count(*)::int from identity_files where user_id=$1) files`, [userId]);
  return r!.named && r!.files === IDENTITY_KINDS.length;
}
const approved = async (q: Q, userId: number) => (await q(`select 1 from stores where owner_id=$1 and verification='verified'`, [userId])).length > 0;

/** Enregistre le nom et le pseudo déclarés. Un dossier déjà contrôlé ne se remplace pas sans l'administration. */
export async function saveName(q: Q, userId: number, name: string, piUsername: string) {
  const [old] = await q('select full_name,pi_username from seller_identity where user_id=$1', [userId]);
  if (old?.full_name === name && old.pi_username === piUsername) return;
  if (old?.pi_username && await approved(q, userId)) fail(409, 'Votre dossier est déjà validé. Écrivez à l’assistance pour le modifier.');
  await q(`insert into seller_identity(user_id,full_name,pi_username) values($1,$2,$3)
    on conflict(user_id) do update set full_name=excluded.full_name, pi_username=excluded.pi_username, consent_at=now(), updated_at=now()`, [userId, name, piUsername]);
}

export function identityRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;
  const g = guards(ctx);

  // Le vendeur voit l'état de son dossier, pas les images : elles ne ressortent que vers l'administration.
  app.get('/api/merchant/identity', async req => {
    const u = await g.user(req);
    const [n] = await db.q('select full_name,pi_username from seller_identity where user_id=$1', [u.id]);
    const files = await db.q('select kind from identity_files where user_id=$1', [u.id]);
    return { full_name: n?.full_name ?? '', pi_username: n?.pi_username ?? '', files: files.map(f => f.kind), locked: await approved(db.q, u.id) };
  });
  app.put<{ Params: { kind: string } }>('/api/merchant/identity/:kind', { bodyLimit: 1_000_000 }, async req => {
    const u = await g.user(req), k = parse(kind, req.params.kind);
    await requireSubscription(db.q, u.id);
    const { data } = parse(z.object({ data: z.string().max(900_000) }), req.body);
    const bytes = Buffer.from(data, 'base64'), mime = imageMime(bytes);
    await db.tx(async q => {
      const exists = (await q('select 1 from identity_files where user_id=$1 and kind=$2', [u.id, k])).length > 0;
      if (exists && await approved(q, u.id)) fail(409, 'Votre dossier est déjà validé. Écrivez à l’assistance pour le modifier.');
      await q('insert into identity_files(user_id,kind,mime,bytes) values($1,$2,$3,$4) on conflict(user_id,kind) do update set mime=excluded.mime, bytes=excluded.bytes, created_at=now()', [u.id, k, mime, bytes]);
      await audit(q, u.id, 'identity.sent', `user:${u.id}`, { kind: k });
    });
    return { ok: true };
  });

  app.get<{ Params: { id: string; kind: string } }>('/api/admin/identity/:id/:kind', async (req, reply) => {
    const u = await g.role(req, 'moderator');
    const userId = id(req.params.id), k = parse(kind, req.params.kind);
    const [f] = await db.q<{ mime: string; bytes: Buffer }>('select mime,bytes from identity_files where user_id=$1 and kind=$2', [userId, k]);
    if (!f) fail(404, 'Document introuvable');
    await audit(db.q, u.id, 'identity.viewed', `user:${userId}`, { kind: k });
    return reply.header('cache-control', 'no-store').send({ image: `data:${f!.mime};base64,${f!.bytes.toString('base64')}` });
  });
}
