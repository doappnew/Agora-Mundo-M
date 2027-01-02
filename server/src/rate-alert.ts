import type { Db } from './db.ts';
import { notify } from './http.ts';
import { piRate } from './rate.ts';
import { reprice } from './auto-price.ts';

/** Mouvement, à la hausse ou à la baisse, à partir duquel les vendeurs sont prévenus. */
export const RATE_ALERT_THRESHOLD = 0.1;
export interface RateAlert { from: number; to: number; at: string }

/** Compare le cours au dernier cours signalé. Au-delà du seuil, prévient les vendeurs une seule fois et repart de ce nouveau cours. */
export async function checkRate(db: Db, usd: number): Promise<RateAlert | null> {
  return db.tx(async q => {
    const created = await q(`insert into platform_settings(key,value) values('pi_rate_reference',$1::jsonb) on conflict(key) do nothing returning key`, [JSON.stringify({ usd })]);
    if (created.length) return null;
    const [row] = await q<{ usd: string }>(`select value->>'usd' usd from platform_settings where key='pi_rate_reference' for update`);
    const from = Number(row!.usd);
    // La petite marge évite de manquer un mouvement de 10 % pile à cause des arrondis.
    if (Math.abs(usd / from - 1) < RATE_ALERT_THRESHOLD - 1e-9) return null;
    const alert: RateAlert = { from, to: usd, at: new Date().toISOString() };
    await q(`update platform_settings set value=$1::jsonb where key='pi_rate_reference'`, [JSON.stringify({ usd })]);
    await q(`insert into platform_settings(key,value) values('pi_rate_alert',$1::jsonb) on conflict(key) do update set value=excluded.value`, [JSON.stringify(alert)]);
    const owners = await q<{ owner_id: number }>(`select owner_id from stores s where s.status='active' and exists(select 1 from products p where p.store_id=s.id and p.status='published' and not p.auto_price)`);
    for (const o of owners) await notify(q, o.owner_id, 'pi_rate', { from, to: usd });
    return alert;
  });
}

/** Surveille le cours tant que le serveur est éveillé, et dès son réveil. */
export function startRateWatch(db: Db, warn: (m: string) => void) {
  const tick = async () => {
    try { const rate = await piRate(fetch, warn); if (rate) { await reprice(db, rate); await checkRate(db, rate.usd); } } catch (e: any) { warn(e.message); }
  };
  setInterval(tick, 11 * 60_000).unref();
  void tick();
}
