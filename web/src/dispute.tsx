import { useState } from 'react';
import { api, useApi } from './api.tsx';
import { date, t } from './i18n.ts';
import { State, uploadImage, useAction } from './ui.tsx';

const ROLE = { buyer: 'Acheteur', seller: 'Vendeur', admin: 'Administration' } as const;

function Thread({ subId }: { subId: number }) {
  const { data, error, reload } = useApi<any>(`/disputes/${subId}`);
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<string>();
  const { run, busy } = useAction();
  return <State data={data} error={error}>{() => <div className="space-y-2">
    <p className="text-ink/70">{t('Motif')} : {data.reason}</p>
    {data.messages.map((m: any, i: number) => <div key={i} className="rounded-xl bg-cream p-2"><strong>{t(ROLE[m.role as keyof typeof ROLE])}</strong> <span className="text-[11px] text-ink/50">{date(m.created_at)}</span><p className="whitespace-pre-line break-words">{m.body}</p>{m.photo_url && <a href={m.photo_url} target="_blank" rel="noreferrer"><img src={m.photo_url} alt={t('Photo jointe')} className="mt-1 max-h-48 rounded-lg" /></a>}</div>)}
    {data.resolution && <p className="font-bold">{t('Décision')} : {data.resolution}</p>}
    {data.status === 'open' && <form className="space-y-2" onSubmit={async e => { e.preventDefault(); if (await run(() => api(`/disputes/${subId}`, 'POST', { body, photo }))) { setBody(''); setPhoto(undefined); reload(); } }}>
      <textarea className="field" required minLength={2} maxLength={1000} value={body} onChange={e => setBody(e.target.value)} placeholder={t('Votre réponse')} aria-label={t('Votre réponse')} />
      <label className="block text-xs font-bold">{t('Photo (preuve)')}<input type="file" accept="image/*" className="field mt-1" onChange={e => { const file = e.target.files?.[0]; if (file) run(async () => setPhoto(await uploadImage(file))); }} /></label>
      {photo && <img src={photo} alt="" className="max-h-24 rounded-lg" />}
      <button className="btn !py-1.5" disabled={busy}>{t('Ajouter au dossier')}</button></form>}
  </div>}</State>;
}

export function Dispute({ subId }: { subId: number }) {
  const [open, setOpen] = useState(false);
  return <div className="w-full"><button type="button" className="btn-soft !py-1.5" onClick={() => setOpen(!open)}>{t('Dossier du litige')}</button>{open && <div className="mt-2 text-sm"><Thread subId={subId} /></div>}</div>;
}
