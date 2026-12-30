import type { FastifyRequest } from 'fastify';
import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import type { Db, Q } from './db.ts';
import type { Config } from './config.ts';
import type { Pi } from './pi.ts';

export class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) { super(message); this.statusCode = statusCode; }
}
export const fail = (code: number, msg: string): never => { throw new HttpError(code, msg); };
export interface Ctx { db: Db; pi: Pi; config: Config; }
export interface User { id: number; pi_uid: string; username: string; roles: string[]; }

export const parse = <T extends z.ZodType>(schema: T, data: unknown): z.infer<T> => {
  const r = schema.safeParse(data ?? {});
  if (!r.success) fail(400, r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(' ; '));
  return r.data as z.infer<T>;
};
export const id = (v: unknown) => parse(z.coerce.number().int().positive(), v);
export const amount = z.coerce.number().positive().max(1e9).transform(n => Math.round(n * 1e7) / 1e7);

const key = (c: Config) => new TextEncoder().encode(c.SESSION_SECRET!);
export const signSession = (c: Config, userId: number) =>
  new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(String(userId)).setExpirationTime('30d').sign(key(c));

export function guards({ db, config }: Ctx) {
  async function user(req: FastifyRequest): Promise<User> {
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (!token) fail(401, 'Connexion requise');
    let sub = '';
    try { sub = (await jwtVerify(token!, key(config), { algorithms: ['HS256'] })).payload.sub!; }
    catch { fail(401, 'Session expirée'); }
    // Rôles relus en base à chaque requête : un retrait de droit est immédiat.
    const [u] = await db.q(`select id,pi_uid,username,blocked,
      array(select role from user_roles r where r.user_id=u.id) roles from users u where id=$1`, [sub]);
    if (!u || u.blocked) fail(403, 'Compte indisponible');
    return u;
  }
  async function role(req: FastifyRequest, ...allowed: string[]) {
    const u = await user(req);
    if (!u.roles.some(r => r === 'super_admin' || allowed.includes(r))) fail(403, 'Accès refusé');
    return u;
  }
  /** La boutique est toujours déduite de la session, jamais de l'URL. */
  async function store(req: FastifyRequest) {
    const u = await user(req);
    const [s] = await db.q('select * from stores where owner_id=$1', [u.id]);
    if (!s) fail(404, "Vous n'avez pas encore de boutique");
    return { user: u, store: s };
  }
  return { user, role, store };
}

export const activeSubscription = async (q: Q, userId: number) => (await q(
  `select s.*, p.code, p.name plan_name, p.max_products, p.promotions from subscriptions s
   join subscription_plans p on p.id=s.plan_id
   where s.user_id=$1 and not s.suspended and now() >= s.starts_at and now() < s.ends_at
   order by s.ends_at desc limit 1`, [userId]))[0];

export const requireSubscription = async (q: Q, userId: number) =>
  (await activeSubscription(q, userId)) ?? fail(402, 'Inscription marchand requise');

export const notify = (q: Q, userId: number, kind: string, data: object = {}) =>
  q('insert into notifications(user_id,kind,data) values($1,$2,$3)', [userId, kind, data]);
/** Prévient les personnes qui peuvent valider les boutiques. */
export const notifyReviewers = (q: Q, data: object = {}, kind = 'store_pending') => q(`insert into notifications(user_id,kind,data)
  select distinct user_id,$2,$1::jsonb from user_roles where role in ('super_admin','moderator')`, [JSON.stringify(data), kind]);
export const audit = (q: Q, actor: number | null, action: string, target: string, detail: object = {}) =>
  q('insert into audit_logs(actor_id,action,target,detail) values($1,$2,$3,$4)', [actor, action, target, detail]);
