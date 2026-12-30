import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { fail, guards, id, notify, parse, type Ctx } from './http.ts';

/** Dossier d'un litige : l'acheteur, le vendeur concerné et l'administration seulement. */
export function disputeRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;
  const g = guards(ctx);
  type P = { Params: { id: string } };

  async function open(req: any, subId: number) {
    const u = await g.user(req);
    const [d] = await db.q(`select r.id,r.status,r.reason,r.resolution,o.buyer_id,s.owner_id from reports r
      join sub_orders so on so.id=r.sub_order_id join orders o on o.id=so.order_id join stores s on s.id=so.store_id
      where so.id=$1 and r.kind='dispute' order by r.id desc limit 1`, [subId]);
    const role = !d ? null : u.id === d.buyer_id ? 'buyer' : u.id === d.owner_id ? 'seller'
      : u.roles.some(r => ['super_admin', 'moderator', 'finance'].includes(r)) ? 'admin' : null;
    if (!role) fail(404, 'Litige introuvable');
    return { u, d: d!, role: role! };
  }

  app.get<P>('/api/disputes/:id', async req => {
    const { d } = await open(req, id(req.params.id));
    const messages = await db.q('select role,body,photo_url,created_at from dispute_messages where report_id=$1 order by id', [d.id]);
    return { status: d.status, reason: d.reason, resolution: d.resolution, messages };
  });
  app.post<P>('/api/disputes/:id', async req => {
    const { u, d, role } = await open(req, id(req.params.id));
    const b = parse(z.object({ body: z.string().trim().min(2).max(1000), photo: z.string().regex(/^\/api\/media\/[0-9a-f-]{36}$/).optional() }), req.body);
    if (d.status !== 'open') fail(409, 'Ce litige est clos');
    if (b.photo && !(await db.q('select 1 from media where id=$1 and owner_id=$2', [b.photo.slice(-36), u.id])).length) fail(400, 'Image non reconnue');
    const [{ n }] = await db.q('select count(*)::int n from dispute_messages where report_id=$1', [d.id]);
    if (n >= 60) fail(409, 'Dossier complet : attendez la décision');
    await db.q('insert into dispute_messages(report_id,user_id,role,body,photo_url) values($1,$2,$3,$4,$5)', [d.id, u.id, role, b.body, b.photo ?? null]);
    for (const other of [d.buyer_id, d.owner_id]) if (other !== u.id) await notify(db.q, other, 'dispute', {});
    return { ok: true };
  });
}
