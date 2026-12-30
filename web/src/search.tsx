import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi } from './api.tsx';
import { t } from './i18n.ts';

export function Search() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // Garde le champ actif quand on touche le bouton ou une suggestion, sinon la barre se replie avant le clic.
  const keep = (e: { preventDefault(): void }) => e.preventDefault();
  const { data } = useApi<any[]>(q.trim().length > 1 ? `/suggest?q=${encodeURIComponent(q.trim())}` : null);
  return (
    <form className="relative" onSubmit={e => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(q)}`); setQ(''); input.current?.blur(); }}>
      <div className="flex items-center gap-1 h-[36px] rounded-full bg-[#f5f5f5] pl-1 pr-[3px] transition-all duration-300 focus-within:h-[44px] focus-within:bg-white focus-within:ring-2 focus-within:ring-leaf">
        <input ref={input} enterKeyHint="search" className="min-w-0 flex-1 bg-transparent px-3 text-[13px] focus:text-base text-ink outline-none" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Rechercher')} aria-label={t('Rechercher')} />
        <button onMouseDown={keep} className="grid h-[30px] w-[42px] shrink-0 place-items-center rounded-full bg-ink text-white" aria-label={t('Rechercher')}>
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg></button>
      </div>
      {!!data?.length && q && <ul onMouseDown={keep} className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl bg-white text-ink shadow-xl ring-1 ring-sand">
        {data.map(s => <li key={s.type + s.ref}><Link onClick={() => { setQ(''); input.current?.blur(); }} className="flex justify-between gap-3 px-4 py-2.5 text-sm hover:bg-cream" to={s.type === 'product' ? `/product/${s.ref}` : s.type === 'store' ? `/store/${s.ref}` : `/market/${s.ref}`}>
          <span className="truncate">{s.label}</span><span className="chip">{t(s.type === 'product' ? 'Produit' : s.type === 'store' ? 'Boutique' : 'Marché')}</span></Link></li>)}
      </ul>}
    </form>
  );
}
