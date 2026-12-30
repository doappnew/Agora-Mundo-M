import { useState, type ReactNode } from 'react';
import { PRIVACY_VERSION, useSession } from './api.tsx';
import { Logo, Market } from './art.tsx';
import { lang, setLang, t } from './i18n.ts';
import { LEGAL } from './legal.ts';

const KEY = 'privacy';
const read = () => { try { return localStorage.getItem(KEY) === String(PRIVACY_VERSION); } catch { return false; } };

/** Parcours d'entrée : bienvenue → confidentialité → connexion Pi → application. */
export function Gate({ children }: { children: ReactNode }) {
  const { me, ready, login } = useSession();
  const [step, setStep] = useState<'welcome' | 'privacy' | 'connect'>(() => read() ? 'connect' : 'welcome');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  if (me) return <>{children}</>;
  if (!ready) return <div className="grid min-h-screen place-items-center shine-light"><Logo className="size-20 animate-pulse" /></div>;
  const accept = () => { try { localStorage.setItem(KEY, String(PRIVACY_VERSION)); } catch { /* accepté pour cette visite */ } setStep('connect'); };
  const [title, body] = LEGAL.privacy;
  return (
    <div className="flex min-h-screen flex-col shine-light text-ink">
      <header className="mx-auto flex w-full max-w-lg items-center gap-3 px-5 pt-5">
        <Logo /><span className="font-display text-xl font-bold">Agora Mundo</span>
        <button onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')} className="ml-auto rounded-full px-3 py-1 text-xs font-bold ring-1 ring-sand">{lang === 'fr' ? 'EN' : 'FR'}</button>
      </header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-5 px-5 py-6">
        {step === 'welcome' && <>
          <img src="/logo-full.webp" alt="Agora Mundo — The world is your market" className="mx-auto w-full max-w-[19rem] mix-blend-multiply" />
          <h1 className="text-center text-3xl leading-tight">{t('Bienvenue au grand marché du monde')}</h1>
          <p className="text-center text-ink/70">{t('Des boutiques indépendantes, des produits de partout, payés en Pi.')}</p>
          <ul className="grid grid-cols-3 gap-2 text-center text-xs font-bold">
            {[['🔒', 'Paiement vérifié'], ['📦', 'Réception confirmée'], ['🏪', 'Vendez à vie']].map(([i, l]) =>
              <li key={l} className="rounded-2xl bg-white px-2 py-3 shadow-md shadow-leaf/10 ring-1 ring-sand"><span className="block text-2xl">{i}</span>{t(l)}</li>)}
          </ul>
          <button className="btn-hot !py-3.5 !text-base" onClick={() => setStep('privacy')}>{t('Commencer')} →</button>
        </>}
        {step === 'privacy' && <>
          <h1 className="text-3xl">{t(title)}</h1>
          <div className="max-h-[50vh] space-y-3 overflow-y-auto rounded-2xl bg-white p-4 text-sm leading-relaxed text-ink shadow-lg shadow-leaf/10 ring-1 ring-sand" tabIndex={0}>
            {body.map(p => <p key={p}>{t(p)}</p>)}
          </div>
          <label className="flex items-start gap-3 text-sm font-bold"><input type="checkbox" className="mt-0.5 size-5 accent-coral" checked={accepted} onChange={e => setAccepted(e.target.checked)} />{t('J’ai lu et j’accepte la politique de confidentialité')}</label>
          <button className="btn-hot !py-3.5" disabled={!accepted} onClick={accept}>{t('Valider et continuer')}</button>
        </>}
        {step === 'connect' && <>
          <img src="/logo-full.webp" alt="Agora Mundo" className="mx-auto w-full max-w-[15rem] mix-blend-multiply" />
          <h1 className="text-center text-3xl">{t('Connectez-vous avec Pi')}</h1>
          <p className="text-center text-sm text-ink/70">{t('Gratuit pour les clients. Aucun mot de passe à créer.')}</p>
          <button className="btn-hot !py-3.5 !text-base" disabled={busy} onClick={async () => { setBusy(true); await login(); setBusy(false); }}>{busy ? t('Connexion…') : t('Se connecter')}</button>
          <p className="text-center text-xs text-ink/60">{t('La connexion fonctionne uniquement dans Pi Browser.')}</p>
          <button className="text-center text-xs underline" onClick={() => { setAccepted(false); setStep('privacy'); }}>{t('Relire la politique de confidentialité')}</button>
        </>}
      </main>
    </div>
  );
}
