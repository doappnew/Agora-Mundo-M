import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, useSession } from '../api.tsx';
import { t } from '../i18n.ts';
import { Guard, uploadImage } from '../ui.tsx';

interface Msg { id: number; from_store: boolean; body: string; photo_url: string | null; created_at: string; read: boolean }
interface Thread { peer: { name: string; logo: string | null; online: boolean }; messages: Msg[] }
const two = (n: number) => String(n).padStart(2, '0');
const stamp = (v: string) => { const d = new Date(v); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };

/** Le fil est relu toutes les 2,5 secondes tant que l'écran est visible. */
function useThread(path: string) {
  const [data, setData] = useState<Thread>();
  const [error, setError] = useState('');
  const load = useCallback(() => api<Thread>(path).then(d => { setData(d); setError(''); }, e => setError(e.message)), [path]);
  useEffect(() => {
    let live = true, timer: ReturnType<typeof setTimeout>;
    const tick = async () => { if (!document.hidden) await load(); if (live) timer = setTimeout(tick, 2500); };
    setData(undefined); tick();
    return () => { live = false; clearTimeout(timer); };
  }, [load]);
  return { data, error, load };
}

/** Écran de discussion plein écran, pour le client comme pour le vendeur. */
function Screen({ path, mine, title, initial = '', intro, topics }: { path: string; mine: 'store' | 'client'; title?: string; initial?: string; intro?: string; topics?: string[] }) {
  const { data, error, load } = useThread(path);
  const { toast } = useSession();
  const nav = useNavigate();
  const [body, setBody] = useState(initial);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const count = data?.messages.length ?? 0;
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [count]);
  const send = async (m: { body?: string; photo?: string }) => { await api(path, 'POST', m); await load(); };
  const guard = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e: any) { toast(e.message || t('Message non envoyé')); } finally { setBusy(false); } };
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#f2f3f7]">
      <header className="flex h-14 shrink-0 items-center gap-3 bg-white px-3 shadow-sm">
        <button className="px-1 text-3xl leading-none" aria-label={t('Retour')} onClick={() => history.length > 1 ? nav(-1) : nav('/messages')}>‹</button>
        {data?.peer.logo && <img src={data.peer.logo} alt="" className="size-9 rounded-full object-cover" />}
        <span className="min-w-0 flex-1">
          <h1 className="truncate text-base leading-tight">{data?.peer.name ?? title ?? '…'}</h1>
          {data && <span className={`flex items-center gap-1 text-[11px] ${data.peer.online ? 'text-[#16874a]' : 'text-ink/50'}`}><span className={`size-2 rounded-full ${data.peer.online ? 'bg-[#22b566]' : 'bg-ink/25'}`} />{data.peer.online ? t('En ligne') : t('Hors ligne')}</span>}
        </span>
      </header>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl space-y-3 px-3 py-3">
          <p className="mx-auto w-fit max-w-full rounded-lg bg-white px-3 py-1.5 text-center text-[11px] text-ink/60">{t('Ne payez jamais en dehors de l’application.')}</p>
          {intro && <div className="w-fit max-w-[80%] rounded-lg bg-white px-3.5 py-2.5 text-sm">{intro}</div>}
          {topics && <div className="flex flex-wrap gap-2">{topics.map(x => <button key={x} type="button" className="rounded-full border border-promo bg-white px-3 py-1.5 text-[13px] font-bold text-promo" onClick={() => { setBody(`${x} : `); document.querySelector('textarea')?.focus(); }}>{x}</button>)}</div>}
          {error && !data && <p className="text-center text-sm text-promo">{error}</p>}
          {data?.messages.map(m => {
            const own = m.from_store === (mine === 'store');
            return <div key={m.id} className={`flex flex-col ${own ? 'items-end' : 'items-start'}`}>
              <span className="text-[11px] text-ink/45">{stamp(m.created_at)}</span>
              <div className={`msg max-w-[80%] rounded-lg px-3.5 py-2.5 text-sm ${own ? 'msg-own bg-[#ffd9df]' : 'bg-white'}`}>
                {m.photo_url && <a href={m.photo_url} target="_blank" rel="noreferrer"><img src={m.photo_url} alt={t('Photo')} className="max-h-60 rounded-md" onLoad={() => end.current?.scrollIntoView({ block: 'end' })} /></a>}
                {m.body && <p className="whitespace-pre-line break-words">{m.body}</p>}
              </div>
              {own && <span className={`text-[11px] ${m.read ? 'text-ink/45' : 'text-promo'}`}>{m.read ? t('Lu') : t('Non lu')}</span>}
            </div>;
          })}
          <div ref={end} />
        </div>
      </div>
      <form className="shrink-0 border-t border-sand bg-white pb-[env(safe-area-inset-bottom)]" onSubmit={e => { e.preventDefault(); if (body.trim()) guard(async () => { await send({ body }); setBody(''); }); }}>
        <div className="mx-auto flex max-w-2xl items-end gap-2 px-3 py-2">
          <textarea className="max-h-28 min-h-10 flex-1 resize-none bg-transparent py-2 text-base outline-none" rows={body.length > 36 ? 3 : 1} maxLength={1000} value={body} onChange={e => setBody(e.target.value)} placeholder={t('Écrivez votre message ici')} aria-label={t('Votre message')} />
          <label className="grid size-10 shrink-0 cursor-pointer place-items-center" aria-label={t('Envoyer une photo')}>
            <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h18v16H3zM4 18l6-7 4 5 2.500-3 4 5M15.500 8.500h.1" /></svg>
            <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) guard(async () => send({ photo: await uploadImage(file) })); }} />
          </label>
          {body.trim() && <button className="btn shrink-0 !bg-none !bg-promo !px-4" disabled={busy}>{t('Envoyer')}</button>}
        </div>
      </form>
    </div>
  );
}

function Conversation() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const about = params.get('p');
  return <Screen path={`/messages/${slug}`} mine="client" initial={about ? `${t('Bonjour, je suis intéressé par')} « ${about} ».` : params.get('devis') ? `${t('Bonjour, je souhaite un devis pour')} ` : ''} />;
}
function ClientConversation() {
  const { id } = useParams();
  return <Screen path={`/merchant/messages/${id}`} mine="store" />;
}
function Support() {
  return <Screen path="/support" mine="client" title={t('Assistance Agora Mundo')} intro={t('Bonjour ! Écrivez ici votre plainte, votre avis ou votre préoccupation. Une personne de l’équipe Agora Mundo vous répondra dans cette discussion.')} topics={[t('Plainte'), t('Avis'), t('Préoccupation')]} />;
}
function SupportCase() {
  const { id } = useParams();
  return <Screen path={`/admin/support/${id}`} mine="store" />;
}
export const Assistance = () => <Guard><Support /></Guard>;
export const AssistanceCase = () => <Guard><SupportCase /></Guard>;
export const Chat = () => <Guard><Conversation /></Guard>;
export const MerchantChat = () => <Guard><ClientConversation /></Guard>;
