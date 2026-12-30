import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
pg.types.setTypeParser(20, Number); // bigint
export type Q = <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;
export interface Db { q: Q; tx<T>(fn: (q: Q) => Promise<T>): Promise<T>; end(): Promise<void>; }
export function connect(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  const q: Q = async (sql, params) => (await pool.query(sql, params as any[])).rows;
  return {
    q,
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const out = await fn(async (sql, p) => (await c.query(sql, p as any[])).rows);
        await c.query('commit');
        return out;
      } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
    },
    end: () => pool.end(),
  };
}
export async function migrate(db: Db) {
  await db.q('create table if not exists schema_migrations(name text primary key, at timestamptz default now())');
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
    if ((await db.q('select 1 from schema_migrations where name=$1', [name])).length) continue;
    const sql = await readFile(new URL(name, dir), 'utf8');
    await db.tx(async q => { await q(sql); await q('insert into schema_migrations(name) values($1)', [name]); });
  }
}
