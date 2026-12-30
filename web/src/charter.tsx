import { useEffect, useRef, useState } from 'react';
import { t } from './i18n.ts';
import { LEGAL } from './legal.ts';

/** La case ne s'active qu'après avoir fait défiler la charte jusqu'au bout. */
export function Charter({ accepted, onChange }: { accepted: boolean; onChange: (v: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState(false);
  const check = () => { const e = box.current; if (e && e.scrollTop + e.clientHeight >= e.scrollHeight - 8) setRead(true); };
  useEffect(check, []);
  const [title, body] = LEGAL.charter!;
  return <fieldset className="space-y-2 rounded-xl bg-cream p-3 md:col-span-2">
    <legend className="text-sm font-bold">{t(title)}</legend>
    <div ref={box} onScroll={check} tabIndex={0} aria-label={t(title)} className="h-56 space-y-2 overflow-y-auto rounded-xl bg-white p-3 text-[13px]">{body.map(p => <p key={p}>{t(p)}</p>)}</div>
    {!read && <p className="text-xs text-coral">{t('Faites défiler jusqu’à la fin pour pouvoir accepter.')}</p>}
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" disabled={!read} checked={accepted} onChange={e => onChange(e.target.checked)} />{t('J’ai lu toute la charte et je l’accepte.')}</label>
  </fieldset>;
}
