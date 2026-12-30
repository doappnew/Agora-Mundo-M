import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { fail, guards, id, notify, notifyReviewers, parse, type Ctx } from './http.ts';

/** Un correspondant vu depuis moins de 45 secondes est « en ligne ». */
const ONLINE = `coalesce(last_seen>now()-interval '45 seconds',false)`;
const Message = z.object({ body: z.string().trim().max(1000).default(''), photo: z.string().regex(/^\/api\/media\/[0-9a-f-]{36}$/).optional() })
  .refine(m => m.body || m.photo, 'Message vide');

export function chatRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx, g = guards(ctx);
  const seen = (userId: number) => db.q('update users set last_seen=now() where id=$1', [userId]);
  const online = async (userId: number) => (await db.q(`select ${ONLINE} online from users where id=$1`, [userId]))[0].online as boolean;

  /** Lit le fil et marque comme lus les messages reçus de l'autre partie. */
  const thread = async (storeId: number, customerId: number, fromStore: boolean) => {
    await db.q('update messages set read_at=now() where store_id=$1 and customer_id=$2 and from_store=$3 and read_at is null', [storeId, customerId, !fromStore]);
    return (await db.q(`select id,from_store,body,photo_url,created_at,read_at is not null as read from messages
      where store_id=$1 and customer_id=$2 order by id desc limit 200`, [storeId, customerId])).reverse();
  };
  const post = async (userId: number, storeId: number, customerId: number, fromStore: boolean, input: unknown) => {
    const m = parse(Message, input);
    if (m.photo && !(await db.q('select 1 from media where id=$1 and owner_id=$2', [m.photo.split('/').pop(), userId])).length) fail(403, 'Image non autorisée');
    await db.q('insert into messages(store_id,customer_id,from_store,body,photo_url) values($1,$2,$3,$4,$5)', [storeId, customerId, fromStore, m.body, m.photo ?? null]);
    await seen(userId);
  };
  const shop = async (slug: string, userId: number) => {
    const [s] = await db.q(`select id,owner_id,name,logo_url from stores where slug=$1 and status='active' and verification='verified'`, [slug]);
    if (!s || s.owner_id === userId) fail(404, 'Boutique introuvable');
    return s;
  };

  // Assistance : la discussion entre un utilisateur et l'équipe (administration et modération).
  const supportThread = async (userId: number, team: boolean) => {
    await db.q('update support_messages set read_at=now() where user_id=$1 and from_team=$2 and read_at is null', [userId, !team]);
    return (await db.q(`select id,from_team as from_store,body,photo_url,created_at,read_at is not null as read
      from support_messages where user_id=$1 order by id desc limit 200`, [userId])).reverse();
  };
  const supportPost = async (authorId: number, userId: number, team: boolean, input: unknown) => {
    const m = parse(Message, input);
    if (m.photo && !(await db.q('select 1 from media where id=$1 and owner_id=$2', [m.photo.split('/').pop(), authorId])).length) fail(403, 'Image non autorisée');
    await db.q('insert into support_messages(user_id,from_team,body,photo_url) values($1,$2,$3,$4)', [userId, team, m.body, m.photo ?? null]);
    await seen(authorId);
  };
  const isTeam = (roles: string[]) => roles.some(r => r === 'super_admin' || r === 'moderator');
  app.get('/api/support', async req => {
    const u = await g.user(req);
    await seen(u.id);
    const [{ online: here }] = await db.q(`select exists(select 1 from users u join user_roles r on r.user_id=u.id
      where r.role in ('super_admin','moderator') and u.id<>$1 and ${ONLINE.replace('last_seen', 'u.last_seen')}) online`, [u.id]);
    return { peer: { name: 'Assistance Agora Mundo', logo: '/icon-192.png', online: here }, messages: await supportThread(u.id, false) };
  });
  app.post('/api/support', async req => {
    const u = await g.user(req);
    await supportPost(u.id, u.id, false, req.body);
    await notifyReviewers(db.q, {}, 'support');
    return { ok: true };
  });
  app.get('/api/admin/support', async req => {
    await g.role(req, 'moderator');
    return db.q(`select distinct on (m.user_id) m.user_id customer_id,u.username,m.body,m.photo_url,not m.from_team as from_client,m.from_team as from_store,m.created_at,
      (select count(*)::int from support_messages x where x.user_id=m.user_id and not x.from_team and x.read_at is null) unread
      from support_messages m join users u on u.id=m.user_id order by m.user_id,m.id desc`);
  });
  const asker = async (userId: number) => (await db.q('select u.username from support_messages m join users u on u.id=m.user_id where m.user_id=$1 limit 1', [userId]))[0] ?? fail(404, 'Conversation introuvable');
  app.get<{ Params: { id: string } }>('/api/admin/support/:id', async req => {
    const me = await g.role(req, 'moderator'), userId = id(req.params.id), c = await asker(userId);
    await seen(me.id);
    return { peer: { name: `@${c.username}`, logo: null, online: await online(userId) }, messages: await supportThread(userId, true) };
  });
  app.post<{ Params: { id: string } }>('/api/admin/support/:id', async req => {
    const me = await g.role(req, 'moderator'), userId = id(req.params.id);
    await asker(userId);
    await supportPost(me.id, userId, true, req.body);
    await notify(db.q, userId, 'support_reply', {});
    return { ok: true };
  });

  // Signal de présence, avec le nombre de messages à lire.
  app.post('/api/ping', async req => {
    const u = await g.user(req);
    await seen(u.id);
    const [{ n }] = await db.q(`select count(*)::int n from messages m join stores s on s.id=m.store_id
      where m.read_at is null and ((m.customer_id=$1 and m.from_store) or (s.owner_id=$1 and not m.from_store))`, [u.id]);
    const [{ help }] = await db.q(`select count(*)::int help from support_messages where read_at is null and user_id=$1 and from_team`, [u.id]);
    const [{ waiting }] = isTeam(u.roles) ? await db.q('select count(*)::int waiting from support_messages where read_at is null and not from_team') : [{ waiting: 0 }];
    return { unread: n + help + waiting };
  });

  // Côté client
  app.get('/api/messages', async req => db.q(`select distinct on (m.store_id) s.slug,s.name,s.logo_url,m.body,m.photo_url,m.from_store,m.created_at,
     (select count(*)::int from messages x where x.store_id=m.store_id and x.customer_id=$1 and x.from_store and x.read_at is null) unread
     from messages m join stores s on s.id=m.store_id where m.customer_id=$1 order by m.store_id,m.id desc`, [(await g.user(req)).id]));
  app.get<{ Params: { slug: string } }>('/api/messages/:slug', async req => {
    const u = await g.user(req), s = await shop(req.params.slug, u.id);
    await seen(u.id);
    return { peer: { name: s.name, logo: s.logo_url, online: await online(s.owner_id) }, messages: await thread(s.id, u.id, false) };
  });
  app.post<{ Params: { slug: string } }>('/api/messages/:slug', async req => {
    const u = await g.user(req), s = await shop(req.params.slug, u.id);
    await post(u.id, s.id, u.id, false, req.body);
    await notify(db.q, s.owner_id, 'message', {});
    return { ok: true };
  });

  // Côté vendeur : la boutique vient toujours de la session.
  app.get('/api/merchant/messages', async req => db.q(`select distinct on (m.customer_id) m.customer_id,u.username,m.body,m.photo_url,m.from_store,m.created_at,
     (select count(*)::int from messages x where x.store_id=m.store_id and x.customer_id=m.customer_id and not x.from_store and x.read_at is null) unread
     from messages m join users u on u.id=m.customer_id where m.store_id=$1 order by m.customer_id,m.id desc`, [(await g.store(req)).store.id]));
  const client = async (storeId: number, customerId: number) => {
    const [c] = await db.q('select u.username from messages m join users u on u.id=m.customer_id where m.store_id=$1 and m.customer_id=$2 limit 1', [storeId, customerId]);
    if (!c) fail(404, 'Conversation introuvable');
    return c;
  };
  app.get<{ Params: { id: string } }>('/api/merchant/messages/:id', async req => {
    const { user, store } = await g.store(req), customer = id(req.params.id), c = await client(store.id, customer);
    await seen(user.id);
    return { peer: { name: `@${c.username}`, logo: null, online: await online(customer) }, messages: await thread(store.id, customer, true) };
  });
  app.post<{ Params: { id: string } }>('/api/merchant/messages/:id', async req => {
    const { user, store } = await g.store(req), customer = id(req.params.id);
    await client(store.id, customer);
    await post(user.id, store.id, customer, true, req.body);
    await notify(db.q, customer, 'message', { store: store.slug });
    return { ok: true };
  });
}
