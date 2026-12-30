/** Invitation de vendeurs par lien.  */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSession } from './api.tsx';
import { Logo } from './art.tsx';
import { lang, setLang, t } from './i18n.ts';

// Adresse directe de l'application : un lien pinet.com ne doit pas être partagé.
const APP = 'https://agora-mundo-m.onrender.com';

/** Bloc du Profil : le lien personnel à partager. */
export function InviteCard() {
  const { me, toast } = useSession();
  const link = `${APP}/vendre?ref=${encodeURIComponent(me!.username)}`;
  const text = `${t('Ouvrez votre boutique sur Agora Mundo et vendez en Pi :')} ${link}`;
  const copy = () => navigator.clipboard?.writeText(link).then(() => toast(t('Lien copié.')), () => toast(link)) ?? toast(link);
  const pill = 'rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-sand';
  return (
    <section className="rounded-2xl border border-line bg-white p-4">
      <h2 className="font-semibold">{t('Inviter un vendeur')}</h2>
      <p className="mt-1 text-xs break-all text-muted">{link}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={`${pill} bg-ink text-cream`} onClick={copy}>{t('Copier le lien')}</button>
        <a className={pill} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">WhatsApp</a>
        <a className={pill} href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(t('Ouvrez votre boutique sur Agora Mundo et vendez en Pi :'))}`} target="_blank" rel="noreferrer">Telegram</a>
      </div>
    </section>
  );
}

/** Page ouverte par le lien, avant toute connexion. Hors de Pi Browser, elle tente d'y basculer. */
export function Invite() {
  const navigate = useNavigate();
  const { toast } = useSession();
  const query = new URLSearchParams(location.search);
  const ref = query.get('ref')?.replace(/[^\w.-]/g, '').slice(0, 40) ?? '';
  const link = `${location.origin}/vendre${ref ? `?ref=${ref}` : ''}`;
  // « pi=1 » évite de recommencer une fois arrivé dans Pi Browser.
  const deep = `pi://${location.host}/vendre?pi=1${ref ? `&ref=${ref}` : ''}`;
  const inside = query.has('pi') || /PiBrowser/i.test(navigator.userAgent);
  useEffect(() => { if (!inside) location.href = deep; }, []);
  return (
    <div className="flex min-h-screen flex-col shine-light text-ink">
      <header className="mx-auto flex w-full max-w-lg items-center gap-3 px-5 pt-5">
        <Logo /><span className="font-display text-xl font-bold">Agora Mundo</span>
        <button onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')} className="ml-auto rounded-full px-3 py-1 text-xs font-bold ring-1 ring-sand">{lang === 'fr' ? 'EN' : 'FR'}</button>
      </header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4 px-5 py-6 text-center">
        {ref && <p className="text-sm font-bold text-coral">@{ref} {t('vous invite')}</p>}
        <h1 className="text-3xl leading-tight">{t('Ouvrez votre boutique sur Agora Mundo')}</h1>
        <p className="text-ink/70">{t('Vendez vos produits aux pionniers et soyez payé en Pi.')}</p>
        {!inside && <>
          <a className="btn-hot !py-3.5 !text-base" href={deep}>{t('Ouvrir dans Pi Browser')}</a>
          <button className="text-sm underline" onClick={() => navigator.clipboard?.writeText(link).then(() => toast(t('Lien copié.')), () => toast(link)) ?? toast(link)}>{t('Rien ne s’ouvre ? Copiez le lien et collez-le dans Pi Browser.')}</button>
        </>}
        <button className={inside ? 'btn-hot !py-3.5 !text-base' : 'text-sm underline'} onClick={() => navigate('/become-merchant')}>{inside ? t('Créer ma boutique') : t('Je suis déjà dans Pi Browser')}</button>
      </main>
    </div>
  );
}

/** Affiché une seule fois, quand la boutique du vendeur vient d'être validée. */
export function Congrats() {
  const { me } = useSession();
  const [closed, setClosed] = useState(false);
  const store = me?.store;
  const key = `bravo-${store?.slug}`;
  const seen = () => { try { return !!localStorage.getItem(key); } catch { return false; } };
  if (!store || store.verification !== 'verified' || closed || seen()) return null;
  const close = () => { try { localStorage.setItem(key, '1'); } catch { /* fermé pour cette visite */ } setClosed(true); };
  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-ink/60 p-4">
      <div role="dialog" aria-modal="true" aria-label={t('Félicitations !')} className="w-full max-w-md space-y-3 rounded-3xl bg-cream p-5 text-center">
        <p className="text-4xl">🎉</p>
        <h2 className="text-2xl">{t('Félicitations !')}</h2>
        <p className="text-sm">{t('Votre boutique a été créée avec succès.')} <b>{store.name}</b></p>
        <p className="text-sm text-muted">{t('Invitez un ami à créer lui aussi sa boutique :')}</p>
        <div className="text-left"><InviteCard /></div>
        <button className="btn-hot w-full !py-3" onClick={close}>{t('Fermer')}</button>
      </div>
    </div>
  );
}
