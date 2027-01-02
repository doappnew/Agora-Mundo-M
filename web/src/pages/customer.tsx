import { Dispute } from '../dispute.tsx';
import { InviteCard } from '../invite.tsx';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useApi, useSession } from '../api.tsx';
import { date, lang, pi, setLang, status, t } from '../i18n.ts';
import { Articles } from '../legal-view.tsx';
import { LEGAL, PRIVACY, TERMS } from '../legal.ts';
import { Empty, Grid, Guard, State, useAction } from '../ui.tsx';
import { COUNTRIES, findZone, normKey, zonesOf } from '../zones.ts';

function CartView() {
  const [agreed, setAgreed] = useState(false);
  const { data, error, reload } = useApi<any[]>('/cart');
  const { pay, toast } = useSession();
  const { busy, run } = useAction();
  const nav = useNavigate();
  const [delivery, set] = useState({ name: '', phone: '', line: '', city: '', country: '' });
  const qty = (variantId: number, quantity: number) => run(() => api('/cart', 'PUT', { variantId, quantity })).then(reload);
  const order = () => run(async () => {
    const expected = data!.reduce((s, l) => s + Number(l.price) * l.quantity, 0);
    const intent = await api('/checkout', 'POST', { delivery, acceptRules: agreed, expected }).catch(e => { reload(); throw e; });
    const result = await pay(intent);
    if (result === 'completed') { toast(t('Paiement confirmé sur Pi Network')); nav('/orders'); }
    else reload();
  });
  return (
    <State data={data} error={error}>{() => {
      if (!data!.length) return <Empty>{t('Votre panier est vide.')} <Link className="underline" to="/markets">{t('Parcourir les marchés')}</Link></Empty>;
      const stores = [...new Map(data!.map(l => [l.store_id, { name: l.store_name as string, zones: zonesOf(l) }])).values()];
      // Seuls les pays desservis par toutes les boutiques du panier sont proposés.
      const countries = COUNTRIES.filter(c => stores.every(s => s.zones.some(z => normKey(z.country) === normKey(c.value))));
      const zones = delivery.country ? stores.map(s => ({ ...s, zone: findZone(s.zones, delivery.country, delivery.city) })) : [];
      const blocked = delivery.city.trim() ? zones.filter(s => !s.zone) : [];
      const items = data!.reduce((s, l) => s + Number(l.price) * l.quantity, 0), shipping = zones.reduce((a, s) => a + (s.zone?.fee ?? 0), 0);
      const known = zones.length > 0 && zones.every(s => s.zone);
      return (
        <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
          <ul className="space-y-3">{data!.map(l => <li key={l.variant_id} className="card flex gap-3">
            {l.image && <img src={l.image} alt="" className="size-20 rounded-xl object-cover" />}
            <div className="min-w-0 flex-1"><Link to={`/product/${l.product_id}`} className="font-bold">{l.title}</Link><p className="text-xs text-ink/60">{l.store_name} {l.label && `· ${l.label}`}</p><p className="font-bold">{pi(l.price)}</p>
              {!l.available && <p className="text-xs text-coral">{t('Article indisponible')}</p>}</div>
            <div className="flex flex-col items-end justify-between">
              <button className="text-xs underline" onClick={() => qty(l.variant_id, 0)}>{t('Retirer')}</button>
              <div className="flex items-center gap-2"><button className="btn-soft !px-3 !py-1" onClick={() => qty(l.variant_id, l.quantity - 1)}>−</button>{l.quantity}<button className="btn-soft !px-3 !py-1" disabled={l.quantity >= l.stock} onClick={() => qty(l.variant_id, l.quantity + 1)}>+</button></div>
            </div></li>)}</ul>
          <form className="card h-fit space-y-3" onSubmit={e => { e.preventDefault(); order(); }}>
            <h2 className="text-xl">{t('Adresse de livraison')}</h2>
            <select required className="field" aria-label={t('Pays')} value={delivery.country} onChange={e => set({ ...delivery, country: e.target.value })}>
              <option value="">{t('Pays de livraison')}</option>{countries.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
            {!countries.length && <p className="text-xs text-coral">{t('Ces boutiques n’ont aucun pays de livraison en commun. Commandez séparément.')}</p>}
            {([['city', 'Ville'], ['name', 'Nom complet'], ['phone', 'Téléphone'], ['line', 'Adresse']] as const).map(([k, l]) => <input key={k} required minLength={k === 'phone' ? 6 : k === 'name' ? 2 : k === 'line' ? 3 : 1} className="field" placeholder={t(l)} value={delivery[k]} onChange={e => set({ ...delivery, [k]: e.target.value })} />)}
            {blocked.map(s => <p key={s.name} className="text-xs font-bold text-coral">{s.name} : {t('ne livre pas dans cette ville')}. {t('Zones')} : {s.zones.map(z => [z.city, z.country].filter(Boolean).join(', ')).join(' ; ')}</p>)}
            {zones.filter(s => s.zone?.delay).map(s => <p key={s.name} className="text-xs text-ink/60">{s.name} : {t('délai')} {s.zone!.delay}</p>)}
            <div className="space-y-1 border-t border-sand pt-3 text-sm"><p className="flex justify-between"><span>{t('Articles')}</span>{pi(items)}</p><p className="flex justify-between"><span>{t('Livraison')}</span>{known ? pi(shipping) : '—'}</p><p className="flex justify-between text-lg font-bold"><span>{t('Total')}</span>{pi(items + shipping)}</p></div>
            <label className="flex items-start gap-2 text-xs"><input type="checkbox" required className="mt-0.5" checked={agreed} onChange={e => setAgreed(e.target.checked)} /><span>{t('J’accepte les règles d’achat.')} <Link className="underline" to="/legal/charter">{t('Lire la charte')}</Link></span></label>
            <button className="btn-hot w-full" disabled={busy || blocked.length > 0}>{busy ? t('Paiement en cours…') : t('Payer en Pi')}</button>
            <p className="text-xs text-ink/50">{t('La commande n’est confirmée qu’après vérification du paiement par le serveur.')}</p>
          </form>
        </div>
      );
    }}</State>
  );
}
export const Cart = () => <div className="space-y-4"><h1 className="text-3xl">{t('Panier')}</h1><Guard><CartView /></Guard></div>;

const moment = (d: string) => new Date(d).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' });
function Receipt({ id, done }: { id: number; done: () => void }) {
  const [signed, setSigned] = useState(false);
  const { run, busy } = useAction();
  return (
    <form className="mt-3 space-y-2 rounded-xl border-2 border-promo bg-white p-3" onSubmit={e => { e.preventDefault(); run(() => api(`/orders/parts/${id}/received`, 'POST', { signed }), t('Accusé de réception signé')).then(ok => ok && done()); }}>
      <p className="font-bold">✍ {t('Accusé de réception')}</p>
      <p className="text-xs">{t('Signez seulement quand vous avez le colis en main et que vous l’avez vérifié, devant le livreur si possible. Votre signature libère l’argent au vendeur et ne peut pas être annulée.')}</p>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" required className="mt-1" checked={signed} onChange={e => setSigned(e.target.checked)} /><span>{t('J’ai reçu le colis et je l’ai vérifié.')}</span></label>
      <button className="btn-hot w-full" disabled={!signed || busy}>{t('Signer l’accusé de réception')}</button>
    </form>
  );
}
/** Note laissée après la livraison : elle compte dans le niveau du vendeur. */
function Rate({ item, done }: { item: any; done: () => void }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const { run, busy } = useAction();
  if (item.rating) return <p className="mt-2 text-xs">{t('Votre note')} : <span className="text-gold">{'★'.repeat(item.rating)}</span> · {item.title}</p>;
  return <form className="mt-2 space-y-2 rounded-xl bg-white p-3" onSubmit={e => { e.preventDefault(); run(() => api(`/products/${item.productId}/reviews`, 'POST', { rating: stars, comment }), t('Merci pour votre avis')).then(ok => ok && done()); }}>
    <p className="text-xs font-bold">{t('Êtes-vous satisfait ? Notez ce vendeur')} · {item.title}</p>
    <div className="flex gap-1">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-label={`${n} ★`} aria-pressed={stars >= n} className={`text-3xl leading-none ${stars >= n ? 'text-gold' : 'text-ink/20'}`} onClick={() => setStars(n)}>★</button>)}</div>
    {stars > 0 && <><input className="field" maxLength={1000} placeholder={t('Un commentaire (facultatif)')} value={comment} onChange={e => setComment(e.target.value)} /><button className="btn !py-1.5" disabled={busy}>{t('Envoyer ma note')}</button></>}</form>;
}
function OrderList() {
  const { data, error, reload } = useApi<any[]>('/orders');
  const { run, busy } = useAction();
  return (
    <State data={data} error={error}>{() => data!.length ? <>{data!.map(o => <div key={o.id} className="card space-y-3">
      <div className="flex flex-wrap justify-between gap-2"><strong>{t('Commande')} n° {o.id} · {date(o.created_at)}</strong><span><span className="chip">{status(o.status)}</span> <strong>{pi(o.total)}</strong></span></div>
      {o.parts.map((s: any) => <div key={s.id} className="rounded-xl bg-cream p-3 text-sm">
        <div className="flex justify-between"><Link className="font-bold text-leaf" to={`/store/${s.storeSlug}`}>{s.store}</Link><span className="chip">{status(s.status)}</span></div>
        {s.items.map((i: any, n: number) => <p key={n}>{i.quantity} × <Link to={`/product/${i.productId}`} className="underline">{i.title}</Link> {i.label}</p>)}
        {s.status === 'delivered' && s.items.map((i: any, n: number) => <Rate key={`r${n}`} item={i} done={reload} />)}
        {s.tracking && <p>{t('Suivi')} : {s.tracking}</p>}
        <div className="mt-2 flex gap-2">
          {s.proof && <a className="text-xs underline" href={s.proof} target="_blank" rel="noreferrer">{t('Photo de l’envoi')}</a>}
          {(s.status === 'disputed' || s.status === 'refunded') && <Dispute subId={s.id} />}
          {s.signedAt && <span className="text-xs font-bold text-leaf">✍ {t('Accusé de réception signé le')} {moment(s.signedAt)}</span>}
          {['paid', 'preparing', 'shipped', 'out_for_delivery'].includes(s.status) && <button className="btn-soft !py-1.5" onClick={() => { const reason = prompt(t('Décrivez le problème (10 caractères minimum)')); if (reason) run(() => api(`/orders/parts/${s.id}/dispute`, 'POST', { reason }), t('Litige ouvert')).then(reload); }}>{t('Signaler un problème')}</button>}
        </div>
        {['shipped', 'out_for_delivery'].includes(s.status) && <Receipt id={s.id} done={reload} />}
      </div>)}
    </div>)}</> : <Empty>{t('Aucune commande pour le moment.')}</Empty>}</State>
  );
}
export const Orders = () => <div className="space-y-4"><h1 className="text-3xl">{t('Mes commandes')}</h1><Guard><OrderList /></Guard></div>;

function FavoriteList() {
  const { data, error } = useApi<any[]>('/favorites');
  return <State data={data} error={error}>{() => data!.length ? <Grid items={data!} /> : <Empty>{t('Aucun favori pour le moment.')}</Empty>}</State>;
}
export const Favorites = () => <div className="space-y-4"><h1 className="text-3xl">{t('Favoris')}</h1><Guard><FavoriteList /></Guard></div>;

const NOTIFICATIONS: Record<string, string> = { order_paid: 'Votre paiement est confirmé', new_order: 'Nouvelle commande', order_status: 'Votre commande avance', subscription_paid: 'Vous êtes marchand à vie', funds_available: 'Fonds disponibles', payout: 'Reversement effectué', message: 'Nouveau message', dispute: 'Un litige a été ouvert', report_closed: 'Votre dossier est clos', receipt_reminder: 'Avez-vous reçu votre colis ? Signez l’accusé de réception (Gérer les commandes)', receipt_missing: 'Un client n’a pas signé son accusé de réception (Administration, Accusés)', pi_rate_hold: 'Cours de Pi inhabituel : vos prix automatiques sont en pause (Ma boutique)', pi_rate: 'Le cours de Pi a beaucoup bougé : vérifiez les prix de vos produits (Ma boutique)', store_reminder: 'Rappel : envoyez la demande de votre boutique (Ma boutique)', store_approved: 'Félicitations ! Votre boutique a été créée avec succès', store_moderated: 'Le statut de votre boutique a changé', store_pending: 'Une boutique attend votre validation', seller_alert: 'Une boutique atteint 3 litiges ou plus', buyer_report: 'Un vendeur signale un acheteur', support: 'Nouveau message à l’assistance', support_reply: 'L’assistance vous a répondu' };
const ICONS = {
  orders: 'M9 4h6v3H9zM7 5H5v16h14V5h-2M9 12h6M9 16h4', chat: 'M4 4h16v13H9l-5 4zM8 9h8M8 13h5', cart: 'M3 4h3l2 11h10l2-8H7M9 20h.01M18 20h.01',
  heart: 'M12 20s-8-4.500-8-10.500a4.500 4.500 0 0 1 8-2.800 4.500 4.500 0 0 1 8 2.800C20 15.500 12 20 12 20z', shop: 'M4 10v10h16V10M3 10l2-6h14l2 6zM9 20v-5h6v5',
  help: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.300-1 .900-1 1.700M12 17h.01', world: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  lock: 'M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3', exit: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
};
const Row = ({ icon, label, to, onClick, note }: { icon: keyof typeof ICONS; label: string; to?: string; onClick?: () => void; note?: string }) => {
  const inner = <><svg viewBox="0 0 24 24" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[icon]} /></svg>
    <span className="flex-1 text-left">{t(label)}</span>{note && <span className="text-xs text-ink/50">{note}</span>}<span aria-hidden="true" className="text-xl text-ink/40">›</span></>;
  const cls = 'flex w-full items-center gap-4 px-4 py-4 text-[15px]';
  return to ? <Link to={to} className={cls}>{inner}</Link> : <button className={cls} onClick={onClick}>{inner}</button>;
};

function AccountView() {
  const { me, logout } = useSession();
  const { data } = useApi<any[]>('/notifications');
  const payments = useApi<any[]>('/payments').data;
  const seller = !!(me!.store || me!.subscription);
  const staff = me!.roles.some(r => r !== 'merchant');
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl">{t('Mon compte')} · @{me!.username}</h1>
      <InviteCard />
      <nav className="-mx-4 border-y border-sand bg-white md:mx-0 md:rounded-2xl md:border">
        <Row icon="orders" label="Gérer les commandes" to="/orders" />
        <Row icon="chat" label="Messages" to="/messages" />
        <Row icon="cart" label="Panier d’achat" to="/cart" />
        <Row icon="heart" label="Mes favoris" to="/favorites" />
        <Row icon="shop" label={seller ? 'Ma boutique' : 'Comment vendre sur Agora Mundo'} to={seller ? '/merchant' : '/become-merchant'} />
        <Row icon="help" label="Centre d’assistance" to="/legal/help" />
        {staff && <Row icon="lock" label="Administration" to="/admin" />}
      </nav>
      <nav className="-mx-4 border-y border-sand bg-white md:mx-0 md:rounded-2xl md:border">
        <Row icon="world" label="Langue" note={lang === 'fr' ? 'Français' : 'English'} onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')} />
        <Row icon="lock" label="Confidentialité" to="/legal/privacy" />
        <Row icon="exit" label="Se déconnecter" onClick={logout} />
      </nav>
      <div className="card space-y-2"><h3 className="text-lg">{t('Notifications')}</h3>{data?.length ? data.map(n => <p key={n.id} className={`text-sm ${n.read ? '' : 'font-bold'}`}>{t(NOTIFICATIONS[n.kind] ?? n.kind)} <span className="text-ink/50">· {date(n.created_at)}</span></p>) : <p className="text-sm text-ink/60">{t('Rien de nouveau.')}</p>}</div>
      <div className="card space-y-2 md:col-span-2"><h3 className="text-lg">{t('Historique des paiements')}</h3>{payments?.map(p => <p key={p.id} className="flex flex-wrap justify-between gap-2 text-sm"><span>{date(p.created_at)} · {t(p.purpose === 'order' ? 'Commande' : 'Abonnement')}</span><span>{pi(p.amount)} <span className="chip">{status(p.status)}</span></span></p>)}{payments && !payments.length && <p className="text-sm text-ink/60">{t('Aucun paiement.')}</p>}</div>
    </div>
  );
}
export const Account = () => <Guard><AccountView /></Guard>;

export function Legal() {
  const page = useParams().page ?? '';
  const other = LEGAL[page];
  const [title, sections] = page === 'privacy' ? ['Politique de confidentialité', PRIVACY] as const : other ? [other[0], null] as const : ['Conditions d’utilisation', TERMS] as const;
  return <article className="card mx-auto max-w-2xl space-y-4 text-sm leading-relaxed"><h1 className="text-2xl">{t(title)}</h1>
    {sections ? <Articles sections={sections} /> : other![1].map(p => <p key={p}>{t(p)}</p>)}
    <Link className="btn-soft w-full" to={title === 'Conditions d’utilisation' ? '/legal/privacy' : '/legal/terms'}>{t(title === 'Conditions d’utilisation' ? 'Politique de confidentialité' : 'Conditions d’utilisation')}</Link></article>;
}
