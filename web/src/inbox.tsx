import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from './api.tsx';
import { date, t } from './i18n.ts';
import { State } from './ui.tsx';

/** Liste de conversations, rafraîchie en continu. */
export function Conversations({ path, to, empty }: { path: string; to: (m: any) => string; empty: string }) {
  const { data, error, reload } = useApi<any[]>(path);
  useEffect(() => { const timer = setInterval(() => { if (!document.hidden) reload(); }, 5000); return () => clearInterval(timer); }, [path]);
  return <State data={data} error={error}>{() => data!.length
    ? <div className="space-y-2">{[...data!].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(m => {
      const name = m.name ?? `@${m.username}`, mine = m.from_client === undefined ? m.from_store === !!m.username : !m.from_client;
      return <Link key={to(m)} to={to(m)} className="card flex items-center gap-3">
        {m.logo_url ? <img src={m.logo_url} alt="" className="size-12 rounded-full object-cover" /> : <span className="grid size-12 shrink-0 place-items-center rounded-full bg-sand font-bold">{name.replace('@', '')[0]?.toUpperCase()}</span>}
        <span className="min-w-0 flex-1"><strong className="block truncate">{name}</strong><span className={`block truncate text-sm ${m.unread ? 'font-bold text-ink' : 'text-ink/60'}`}>{mine ? `${t('Vous')} : ` : ''}{m.body || `📷 ${t('Photo')}`}</span></span>
        <span className="shrink-0 text-right text-[11px] text-ink/50">{date(m.created_at)}{m.unread > 0 && <span className="ml-auto mt-1 grid size-5 place-items-center rounded-full bg-promo text-[11px] font-bold text-white">{m.unread}</span>}</span>
      </Link>;
    })}</div>
    : <p className="card text-center text-sm text-ink/60">{empty}</p>}</State>;
}
