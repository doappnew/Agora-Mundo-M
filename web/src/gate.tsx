import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { Legal } from './pages/customer.tsx';
import { Invite } from './invite.tsx';
import { PRIVACY_VERSION, useSession } from './api.tsx';
import { Logo, Market } from './art.tsx';
import { lang, setLang, t } from './i18n.ts';
import { Articles } from './legal-view.tsx';
import { PRIVACY, TERMS } from './legal.ts';

const KEY = 'accord-v2';
const read = () => { try { return localStorage.getItem(KEY) === String(PRIVACY_VERSION); } catch { return false; } };

/** Un document à lire jusqu'au bout avant de pouvoir l'accepter. */
function Consent({ step, title, sections, label, onAccept }: { step: number; title: string; sections: [string, string[]][]; label: string; onAccept: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const check = () => { const e = box.current; if (e && e.scrollTop + e.clientHeight >= e.scrollHeight - 8) setRead(true); };
  useEffect(check, []);
  return <>
    <div><p className="text-xs font-bold text-ink/50">{t('Étape {n} sur 2').replace('{n}', String(step))}</p><h1 className="text-2xl">{t(title)}</h1></div>
    <div ref={box} onScroll={check} tabIndex={0} aria-label={t(title)} className="h-[55vh] min-w-0 space-y-4 overflow-y-auto break-words rounded-2xl bg-white p-4 text-[13.5px] leading-relaxed shadow-lg shadow-leaf/10 ring-1 ring-sand"><Articles sections={sections} /></div>
    {!read && <p className="text-xs text-coral">{t('Faites défiler jusqu’à la fin pour pouvoir accepter.')}</p>}
    <label className="flex items-start gap-3 text-sm font-bold"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-coral" disabled={!read} checked={accepted} onChange={e => setAccepted(e.target.checked)} />{t(label)}</label>
    <button className="btn-hot !py-3.5" disabled={!accepted} onClick={onAccept}>{t('Valider et continuer')}</button>
  </>;
}

/** Parcours d'entrée : bienvenue → confidentialité → connexion Pi → application. */
export function Gate({ children }: { children: ReactNode }) {
  const { me, ready, login } = useSession();
  const [step, setStep] = useState<'welcome' | 'terms' | 'privacy' | 'connect'>(() => read() ? 'connect' : 'welcome');
  const [busy, setBusy] = useState(false);
  const { pathname } = useLocation();
  if (pathname === '/vendre') return <Invite />;
  if (me) return <>{children}</>;
  // Les textes légaux se lisent sans connexion (adresses déclarées chez Pi).
  if (pathname.startsWith('/legal/')) return <main className="min-h-screen px-3 py-4 text-ink"><Routes><Route path="/legal/:page" element={<Legal />} /></Routes></main>;
  if (!ready) return <div className="grid min-h-screen place-items-center shine-light"><Logo className="size-20 animate-pulse" /></div>;
  const accept = () => { try { localStorage.setItem(KEY, String(PRIVACY_VERSION)); } catch { /* accepté pour cette visite */ } setStep('connect'); };
  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden shine-light text-ink">
      <header className="mx-auto flex w-full max-w-lg items-center gap-3 px-5 pt-5">
        <Logo /><span className="font-display text-xl font-bold">Agora Mundo</span>
        <button onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')} className="ml-auto rounded-full px-3 py-1 text-xs font-bold ring-1 ring-sand">{lang === 'fr' ? 'EN' : 'FR'}</button>
      </header>
      <main className="mx-auto flex w-full min-w-0 max-w-lg flex-1 flex-col justify-center gap-5 px-5 py-6">
        {step === 'welcome' && <>
          <img src="/logo-full.webp" alt="Agora Mundo — The world is your market" className="mx-auto w-full max-w-[19rem] mix-blend-multiply" />
          <h1 className="text-center text-3xl leading-tight">{t('Bienvenue au grand marché du monde')}</h1>
          <p className="text-center text-ink/70">{t('Des boutiques indépendantes, des produits de partout, payés en Pi.')}</p>
          <ul className="grid grid-cols-3 gap-2 text-center text-xs font-bold">
            {[['🔒', 'Paiement vérifié'], ['📦', 'Réception confirmée'], ['🏪', 'Vendez à vie']].map(([i, l]) =>
              <li key={l} className="rounded-2xl bg-white px-2 py-3 shadow-md shadow-leaf/10 ring-1 ring-sand"><span className="block text-2xl">{i}</span>{t(l)}</li>)}
          </ul>
          <button className="btn-hot !py-3.5 !text-base" onClick={() => setStep('terms')}>{t('Commencer')} →</button>
        </>}
        {step === 'terms' && <Consent key="terms" step={1} title="Conditions d’utilisation" sections={TERMS} label="J’ai lu et j’accepte les conditions d’utilisation" onAccept={() => setStep('privacy')} />}
        {step === 'privacy' && <Consent key="privacy" step={2} title="Politique de confidentialité" sections={PRIVACY} label="J’ai lu et j’accepte la politique de confidentialité" onAccept={accept} />}
        {step === 'connect' && <>
          <img src="/logo-full.webp" alt="Agora Mundo" className="mx-auto w-full max-w-[15rem] mix-blend-multiply" />
          <h1 className="text-center text-3xl">{t('Connectez-vous avec Pi')}</h1>
          <p className="text-center text-sm text-ink/70">{t('Gratuit pour les clients. Aucun mot de passe à créer.')}</p>
          <button className="btn-hot !py-3.5 !text-base" disabled={busy} onClick={async () => { setBusy(true); await login(); setBusy(false); }}>{busy ? t('Connexion…') : t('Se connecter')}</button>
          <p className="text-center text-xs text-ink/60">{t('La connexion fonctionne uniquement dans Pi Browser.')}</p>
          <button className="text-center text-xs underline" onClick={() => setStep('terms')}>{t('Relire les conditions et la confidentialité')}</button>
        </>}
      </main>
    </div>
  );
}
