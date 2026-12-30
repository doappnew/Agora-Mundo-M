/** Crée le premier administrateur sans aucun mot de passe : la personne se connecte avec Pi, puis on la promeut. */
import { connect } from './db.ts';
const [username, role = 'super_admin'] = process.argv.slice(2);
if (!username || !['super_admin', 'finance', 'moderator'].includes(role)) throw new Error('Usage : npm run admin:grant -- <pseudo_pi> [super_admin|finance|moderator]');
const db = connect(process.env.DATABASE_URL!);
const users = await db.q('select id from users where username=$1', [username]);
if (users.length !== 1) throw new Error('Pseudo introuvable : la personne doit d’abord se connecter une fois à l’application.');
await db.q('insert into user_roles values($1,$2) on conflict do nothing', [users[0].id, role]);
await db.q(`insert into audit_logs(action,target,detail) values('admin.granted_cli',$1,$2)`, [`user:${users[0].id}`, { role }]);
console.log(`${username} est maintenant ${role}.`);
await db.end();
