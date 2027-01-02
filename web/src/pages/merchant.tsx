import { piAuthenticate } from '../pi.ts';
import { Charter } from '../charter.tsx';
import { Dispute } from '../dispute.tsx';
import { Conversations } from '../inbox.tsx';
import { COUNTRIES, countryValue, type Zone } from '../zones.ts';
import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { api, CHARTER_VERSION, useApi, useSession } from '../api.tsx';
import { Market } from '../art.tsx';
import { date, lang, pi, status, t } from '../i18n.ts';
import { encodeImage, Empty, Guard, State, uploadImage, useAction } from '../ui.tsx';

export function Become() {
  const { data, error } = useApi<any[]>('/plans');
  const { me, pay, refresh, toast } = useSession();
  const { busy, run } = useAction();
  const [accept, setAccept] = useState(false);
  const nav = useNavigate();
  const join = () => run(async () => {
    const result = await pay(await api('/merchant/subscribe', 'POST', { acceptTerms: true }));
    if (result === 'completed') { await refresh(); toast(t('Vous êtes marchand à vie')); nav('/merchant/store'); }
  });
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="rounded-3xl shine-blue p-6 text-center text-white shadow-xl shadow-leaf/20">
        <Market className="mx-auto w-56" />
        <h1 className="mt-2 text-3xl">{t('Devenir marchand')}</h1>
        <p className="text-sm text-white/90">{t('Payez une seule fois. Vendez pour toujours.')}</p>
      </div>
      {me?.subscription ? <div className="card space-y-3 text-center"><p className="font-bold">{t('Vous êtes déjà marchand.')}</p><Link className="btn" to="/merchant">{t('Ma boutique')}</Link></div>
        : <State data={data} error={error}>{() => !data!.length ? <Empty>{t('L’inscription marchand est momentanément fermée.')}</Empty> : <div className="card space-y-4 ring-2 !ring-coral">
          <p className="text-center"><span className="font-display text-5xl font-bold text-coral">{pi(data![0].price_monthly)}</span><span className="mt-1 block text-xs font-bold uppercase tracking-widest text-ink/60">{t('Paiement unique · à vie')}</span></p>
          <ul className="space-y-1.5 text-sm">{data![0].features.map((f: string) => <li key={f}>✓ {t(f)}</li>)}</ul>
          <p className="rounded-xl bg-cream p-3 text-xs"><strong className="block">{t('Commission sur chaque vente')} : {Number(data![0].commission_rate)} %. {t('Vous recevez')} {100 - Number(data![0].commission_rate)} % {t('du prix des articles, plus vos frais de livraison.')}</strong>{t('Vos fonds sont disponibles après la confirmation de réception.')} {t('Votre boutique devient visible après validation par l’administrateur.')} <Link className="underline" to="/legal/merchants">{t('Lire les conditions')}</Link></p>
          <label className="flex gap-2 text-sm font-bold"><input type="checkbox" checked={accept} onChange={e => setAccept(e.target.checked)} />{t('J’accepte les conditions marchands')}</label>
          <button className="btn-hot w-full !py-3" disabled={!accept || busy} onClick={join}>{t('Payer et devenir marchand')}</button>
        </div>}</State>}
    </div>
  );
}

const EMPTY_STORE = { name: '', slug: '', description: '', about: '', country: '', city: '', address: '', contact: '', shipping_policy: '', return_policy: '', shipping_fee: 0, wallet_address: '', logo_url: null as string | null, banner_url: null as string | null };
/** Adresse publique de boutique : minuscules sans accents, chiffres et tirets. */
const slugify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 40);
const trimSlug = (s: string) => s.replace(/-+$/, '');
/** Traduit « champ: erreur » en une phrase compréhensible, qui reste affichée près du bouton. */
const FIELDS: Record<string, string> = { name: 'Nom commercial', slug: 'Identifiant (adresse publique)', country: 'Pays', city: 'Ville', address: 'Adresse commerciale (facultative)', contact: 'Coordonnées de contact', wallet_address: 'Adresse publique de votre portefeuille Pi (G…)', description: 'Description', about: 'Présentation du commerçant', shipping_policy: 'Politique de livraison', return_policy: 'Politique de retour', delivery_zones: 'Zones de livraison', logo_url: 'Logo', banner_url: 'Bannière' };
const explain = (message: string) => {
  const bad = [...new Set(message.split(' ; ').map(x => FIELDS[x.split(/[.:]/)[0]]).filter(Boolean))];
  return bad.length ? `${t('Demande non envoyée. Vérifiez :')} ${bad.map(x => t(x)).join(', ')}` : `${t('Demande non envoyée.')} ${t(message)}`;
};
const EXAMPLES: Record<string, string> = {
  city: 'Ex. : Cotonou', address: 'Ex. : Carré 250, quartier Fidjrossè', contact: 'Ex. : +229 01 90 00 00 00 (WhatsApp)',
  wallet_address: 'Ex. : GABC…WXYZ (56 caractères, commence par G)',
  description: 'Ex. : Vêtements et accessoires africains pour femmes et enfants',
  about: 'Ex. : Je suis couturière depuis 5 ans à Cotonou. Je fabrique mes modèles à la main.',
  shipping_policy: 'Ex. : Expédition sous 2 jours. Livraison à domicile à Cotonou en 2 à 4 jours.',
  return_policy: 'Ex. : Retour accepté sous 7 jours si l’article est neuf et non porté.',
};
const DOCS = [
  ['pi_menu', 'Capture 1 : menu de l’application Pi Network', 'Ouvrez Pi Network, touchez le menu, puis faites une capture où votre @pseudo est visible.'],
  ['pi_kyc', 'Capture 2 : vérifications du compte Pi', 'Dans le menu Pi Network : profil, puis « Vérifications du compte ». « Vérification d’identité (KYC) : Vérifié » doit être visible. Vous pouvez cacher votre e-mail.'],
] as const;
/** Dossier demandé avant la validation. Les images ne sont visibles que par l'administration. */
function Identity({ value, change }: { value: { full_name: string; pi_username: string; identityConsent?: true }; change: (v: any) => void }) {
  const { data, reload } = useApi<any>('/merchant/identity');
  useEffect(() => { if (data?.full_name && !data.locked) change({ ...value, full_name: data.full_name, pi_username: data.pi_username }); }, [data?.full_name, data?.pi_username]);
  const { run, busy } = useAction();
  if (!data) return null;
  const complete = data.full_name && data.pi_username && data.files.length === DOCS.length;
  if (complete && data.locked) return <p className="text-sm font-bold text-leaf md:col-span-2">✓ {t('Dossier vérifié')}</p>;
  return (
    <fieldset className="space-y-3 rounded-xl bg-cream p-3 md:col-span-2">
      <legend className="text-sm font-bold">🛡 {t('Vérification du vendeur')}</legend>
      <p className="text-xs text-ink/60">{t('Obligatoire pour protéger les acheteurs. Seule l’administration peut voir ces documents.')}</p>
      <label className="block text-xs font-bold">{t('Nom complet (comme dans votre KYC Pi)')}<input className="field mt-1" required={!data.locked} maxLength={120} autoComplete="name" placeholder={t('Ex. : Amina Dossou')} value={value.full_name} onChange={e => change({ ...value, full_name: e.target.value })} /></label>
      <label className="block text-xs font-bold">{t('Nom d’utilisateur Pi')}<input className="field mt-1" required={!data.locked} maxLength={61} autoCapitalize="none" autoCorrect="off" placeholder={t('Ex. : @aminadossou')} value={value.pi_username} onChange={e => change({ ...value, pi_username: e.target.value })} /><span className="mt-1 block font-normal text-ink/60">{t('Écrivez-le exactement comme dans l’application Pi Network. Il sera comparé à vos captures.')}</span></label>
      {DOCS.map(([k, title, help]) => <label key={k} className="block rounded-xl bg-white p-3 text-xs font-bold ring-1 ring-sand">{data.files.includes(k) ? '✅' : '⬜'} {t(title)}<span className="mt-1 block font-normal text-ink/60">{t(help)}</span>
        {data.files.includes(k) && <span className="block text-leaf">{t('Reçu')}{!data.locked && ` · ${t('choisissez une autre image pour le remplacer')}`}</span>}
        {!(data.locked && data.files.includes(k)) && <input type="file" accept="image/*" className="field mt-1" disabled={busy} onChange={e => { const file = e.target.files?.[0]; if (file) run(async () => { await api(`/merchant/identity/${k}`, 'PUT', { data: await encodeImage(file, 1800) }); }, t('Document reçu')).then(reload); e.target.value = ''; }} />}</label>)}
      {!data.full_name && <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" required={!data.locked} checked={!!value.identityConsent} onChange={e => change({ ...value, identityConsent: e.target.checked ? true : undefined })} /><span>{t('J’accepte qu’Agora Mundo conserve ces informations et ces captures pour vérifier mon compte et prévenir la fraude.')} <Link className="underline" to="/legal/privacy">{t('Confidentialité')}</Link></span></label>}
    </fieldset>
  );
}
function StoreForm({ initial }: { initial: typeof EMPTY_STORE }) {
  const [f, set] = useState(initial);
  const [zones, setZones] = useState<Zone[]>(() => ((initial as any).delivery_zones?.length ? (initial as any).delivery_zones : [{ country: countryValue(initial.country ?? ''), city: '', fee: Number(initial.shipping_fee ?? 0), delay: '' }]));
  const zone = (i: number, x: Partial<Zone>) => setZones(z => z.map((v, n) => n === i ? { ...v, ...x } : v));
  const options = (current: string) => <><option value="">{t('Choisir un pays')}</option>{current && !COUNTRIES.some(c => c.value === current) && <option value={current}>{current}</option>}{COUNTRIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</>;
  const { busy, run } = useAction();
  const { toast, refresh } = useSession();
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const signed = ((initial as any).charter_version ?? 0) >= CHARTER_VERSION;
  const [identity, setIdentity] = useState({ full_name: '', pi_username: '', identityConsent: undefined as true | undefined });
  const [agreed, setAgreed] = useState(false);
  const field = (k: keyof typeof EMPTY_STORE, label: string, long = false, required = false) => <label className="block text-xs font-bold">{t(label)}
    {long ? <textarea className="field mt-1" rows={3} maxLength={k === 'description' ? 500 : 2000} placeholder={t(EXAMPLES[k] ?? '')} value={String(f[k] ?? '')} onChange={e => set({ ...f, [k]: e.target.value })} />
      : <input className="field mt-1" required={required} maxLength={k === 'contact' ? 100 : k === 'city' ? 80 : 200} placeholder={t(EXAMPLES[k] ?? '')} value={String(f[k] ?? '')} onChange={e => set({ ...f, [k]: e.target.value })} />}</label>;
  // À la création, l'identifiant suit le nom tant qu'il n'a pas été modifié à la main.
  const rename = (name: string) => set(x => ({ ...x, name, slug: !initial.slug && x.slug === trimSlug(slugify(x.name)) ? trimSlug(slugify(name)) : x.slug }));
  return (
    <form className="card grid gap-3 md:grid-cols-2" onSubmit={async e => {
      e.preventDefault(); setSaving(true); setProblem('');
      // Autorisation nécessaire pour que Pi accepte le reversement automatique vers ce vendeur.
      if (window.Pi) await piAuthenticate(() => {}, ['username', 'payments', 'wallet_address']).catch(() => {});
      try {
        await api('/merchant/store', 'PUT', { ...f, slug: trimSlug(f.slug), wallet_address: String(f.wallet_address ?? '').replace(/\s/g, '').toUpperCase(), shipping_fee: Number(zones[0].fee), delivery_zones: zones.map(z => ({ ...z, fee: Number(z.fee) })), charter_version: undefined, charterAccepted: signed ? undefined : agreed, full_name: identity.full_name || undefined, pi_username: identity.pi_username || undefined, identityConsent: identity.identityConsent });
        toast(t('Boutique enregistrée')); refresh();
      } catch (e: any) { setProblem(explain(e.message)); }
      setSaving(false);
    }}>
      <label className="block text-xs font-bold">{t('Nom commercial')}<input className="field mt-1" required minLength={3} maxLength={60} placeholder={t('Ex. : Chez Amina Mode')} value={f.name} onChange={e => rename(e.target.value)} /></label>
      <label className="block text-xs font-bold">{t('Identifiant (adresse publique)')}<input className="field mt-1" required minLength={3} autoCapitalize="none" placeholder={t('Ex. : chez-amina-mode')} value={f.slug} onChange={e => set({ ...f, slug: slugify(e.target.value) })} />
        <span className="mt-1 block font-normal text-ink/60">{t('Rempli automatiquement. Exemple : infinity-store')}</span></label>
      <label className="block text-xs font-bold">{t('Pays')}<select className="field mt-1" aria-label={t('Pays')} required value={countryValue(f.country)} onChange={e => { const country = e.target.value; set({ ...f, country }); if (zones.length === 1 && (!zones[0].country || zones[0].country === countryValue(f.country))) zone(0, { country }); }}>{options(countryValue(f.country))}</select><span className="mt-1 block font-normal text-ink/40">{t('Ex. : Bénin')}</span></label>{field('city', 'Ville', false, true)}
      {field('address', 'Adresse commerciale (facultative)')}{field('contact', 'Coordonnées de contact')}
      {field('wallet_address', 'Adresse publique de votre portefeuille Pi (G…)')}
      {field('description', 'Description', true)}{field('about', 'Présentation du commerçant', true)}
      {field('shipping_policy', 'Politique de livraison', true)}{field('return_policy', 'Politique de retour', true)}
      {(['logo_url', 'banner_url'] as const).map(k => <label key={k} className="text-xs font-bold">{t(k === 'logo_url' ? 'Logo' : 'Bannière')}<input type="file" accept="image/*" className="field mt-1" onChange={e => { const file = e.target.files?.[0]; if (file) run(async () => { const url = await uploadImage(file); set(x => ({ ...x, [k]: url })); }); }} /><span className="mt-1 block font-normal text-ink/40">{t(k === 'logo_url' ? 'Ex. : image carrée avec le nom de votre boutique' : 'Ex. : photo large de vos produits')}</span>{f[k] && <img src={f[k]!} alt="" className="mt-2 h-16 rounded-xl" />}</label>)}
      <fieldset className="space-y-3 rounded-xl bg-cream p-3 md:col-span-2">
        <legend className="text-sm font-bold">{t('Zones de livraison')}</legend>
        <p className="text-xs text-ink/60">{t('Où livrez-vous ? Un acheteur hors de ces zones ne pourra pas commander. Laissez la ville vide pour couvrir tout le pays.')}</p>
        {zones.map((z, i) => <div key={i} className="grid grid-cols-2 gap-2 rounded-xl bg-white p-2 ring-1 ring-sand">
          <select required className="field col-span-2" aria-label={`${t('Pays desservi')} ${i + 1}`} value={z.country} onChange={e => zone(i, { country: e.target.value })}>{options(z.country)}</select>
          <input className="field" placeholder={t('Ville (ex. : Cotonou)')} maxLength={80} value={z.city} onChange={e => zone(i, { city: e.target.value })} />
          <input className="field" type="number" min="0" step="any" required aria-label={t('Frais de livraison (Pi)')} placeholder={t('Frais de livraison (Pi)')} value={z.fee} onChange={e => zone(i, { fee: e.target.value as any })} />
          <p className="col-span-2 text-xs text-ink/40">{t('Ex. : Bénin, Cotonou, frais 0,5 Pi (mettez 0 si la livraison est gratuite).')}</p>
          <input className="field col-span-2" placeholder={t('Délai (ex. : 2 à 4 jours)')} maxLength={60} value={z.delay} onChange={e => zone(i, { delay: e.target.value })} />
          {zones.length > 1 && <button type="button" className="col-span-2 text-xs underline" onClick={() => setZones(zones.filter((_, n) => n !== i))}>{t('Retirer')}</button>}
        </div>)}
        {zones.length < 40 && <button type="button" className="btn-soft !py-1.5" onClick={() => setZones([...zones, { country: '', city: '', fee: 0, delay: '' }])}>+ {t('Ajouter une zone')}</button>}
      </fieldset>
      <Identity value={identity} change={setIdentity} />
      {!signed && <Charter accepted={agreed} onChange={setAgreed} />}
      <p className="text-xs text-ink/60 md:col-span-2">{t('Ne saisissez jamais votre phrase secrète ni une clé commençant par S.')}</p>
      {problem && <p role="alert" className="rounded-xl bg-coral/10 p-3 text-sm font-bold text-coral md:col-span-2">{problem}</p>}
      {!signed && !agreed && <p className="text-xs text-coral md:col-span-2">{t('Acceptez la charte ci-dessus pour pouvoir envoyer.')}</p>}
      <button className="btn md:col-span-2" disabled={(!signed && !agreed) || busy || saving}>{signed ? t('Enregistrer') : t('Envoyer ma demande de boutique')}</button>
    </form>
  );
}
function StoreSettings() {
  const { me } = useSession();
  const { data, error } = useApi<any>(me?.store ? '/merchant/store' : null);
  if (!me?.store) return <StoreForm initial={EMPTY_STORE} />;
  return <State data={data} error={error}>{() => <><Link className="btn-soft mb-3" to={`/store/${data.slug}`}>{t('Voir ma boutique publique')}</Link>
    <StoreForm initial={Object.fromEntries(Object.entries(EMPTY_STORE).map(([k, v]) => [k, data[k] ?? v]).concat([['charter_version', data.charter_version]])) as typeof EMPTY_STORE} /></>}</State>;
}

const NEW = { title: '', category_id: 0, description: '', brand: '', reference: '', condition: 'new', price: '', promo_price: '', auto_price: true, fiat_currency: 'xof', fiat_price: '', fiat_promo: '', attributes: {} as Record<string, string>, delivery_terms: '', images: [] as string[], variants: [{ label: '', stock: 1 }] as { id?: number; label: string; stock: number }[] };
const CURRENCIES = [['xof', 'FCFA'], ['usd', 'USD ($)'], ['eur', 'EUR (€)']] as const;
const SYMBOL: Record<string, string> = { xof: 'FCFA', usd: '$', eur: '€' };
// Même arrondi que le serveur (auto-price.ts).
const toPi = (amount: string, rate: number) => { const v = Number(amount) / rate; return v > 0 && Number.isFinite(v) ? String(Number(v.toFixed(v >= 1 ? 2 : v >= 0.01 ? 4 : 7))) : ''; };
/** Réservé au vendeur : les clients ne voient que des prix en Pi. */
function PriceCalculator({ f, change }: { f: typeof NEW; change: (v: Partial<typeof NEW>) => void }) {
  const { data } = useApi<any>('/merchant/pi-rate');
  const [typed, setTyped] = useState<string | null>(null);
  const cur = f.fiat_currency, auto = f.auto_price;
  const market = data?.[cur] ? Number(data[cur]) : 0;
  const shown = typed !== null && !auto ? typed : market ? String(Number(market.toPrecision(4))) : '';
  const rate = typed !== null && !auto ? Number(typed) : market;
  useEffect(() => {
    // Un prix fixe ne change que si un montant en devise est saisi.
    if (f.fiat_price && toPi(f.fiat_price, rate)) change({ price: toPi(f.fiat_price, rate) });
    if (f.fiat_promo ? toPi(f.fiat_promo, rate) : auto) change({ promo_price: f.fiat_promo ? toPi(f.fiat_promo, rate) : '' });
  }, [rate, f.fiat_price, f.fiat_promo, auto]);
  return (
    <div className="space-y-3 rounded-2xl border border-ink/15 p-3 md:col-span-2">
      <p className="text-sm font-bold">🧮 {t('Comment fixer le prix ?')}</p>
      <div className="grid gap-2 md:grid-cols-2">{([[true, 'Prix automatique', 'Votre prix en devise reste le même. Le prix en Pi suit le marché tout seul.'], [false, 'Prix fixe en Pi', 'Le prix en Pi ne bouge pas, même si le cours change.']] as const).map(([v, title, text]) =>
        <label key={title} className={`flex gap-2 rounded-xl border-2 p-3 ${auto === v ? 'border-promo' : 'border-sand'}`}><input type="radio" name="price-mode" className="mt-1" checked={auto === v} onChange={() => { setTyped(null); change({ auto_price: v }); }} /><span><strong className="block text-sm">{t(title)}</strong><span className="text-xs text-ink/60">{t(text)}</span></span></label>)}</div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-bold">{t('Devise')}<select className="field mt-1" value={cur} onChange={e => { setTyped(null); change({ fiat_currency: e.target.value, fiat_price: '', fiat_promo: '' }); }}>{CURRENCIES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label>
        <label className="text-xs font-bold">{t('Valeur de 1 Pi')}<input type="number" step="any" min="0" className="field mt-1" readOnly={auto} value={shown} onChange={e => setTyped(e.target.value)} /></label>
        <label className="text-xs font-bold">{t('Prix en devise')}<input type="number" step="any" min="0" required={auto} className="field mt-1" value={f.fiat_price} onChange={e => change({ fiat_price: e.target.value })} /></label>
        <label className="text-xs font-bold">{t('Prix promo en devise')}<input type="number" step="any" min="0" className="field mt-1" value={f.fiat_promo} onChange={e => change({ fiat_promo: e.target.value, ...(e.target.value ? {} : { promo_price: '' }) })} /></label>
      </div>
      <p className="text-xs text-ink/60">{market && (auto || typed === null) ? `${t('Cours du marché, indicatif')} (${data.source}). ` : auto ? `${t('Cours indisponible pour le moment.')} ` : `${t('Indiquez la valeur de 1 Pi dans cette devise.')} `}{t('Vos clients ne voient que le prix en Pi.')}</p>
      {cur !== 'usd' && <p className="text-[10px] text-ink/50"><a className="underline" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates By Exchange Rate API</a></p>}
    </div>
  );
}
function ProductForm({ product, done }: { product: any; done: () => void }) {
  const [f, set] = useState<typeof NEW>(() => product ? { ...NEW, ...product, price: String(Number(product.price)), promo_price: product.promo_price ? String(Number(product.promo_price)) : '',
    fiat_currency: product.fiat_currency ?? 'xof', fiat_price: product.fiat_price ? String(Number(product.fiat_price)) : '', fiat_promo: product.fiat_promo ? String(Number(product.fiat_promo)) : '' } : NEW);
  const cats = useApi<any[]>('/categories').data ?? [];
  const { busy, run } = useAction();
  const save = async (publish: boolean) => {
    const ok = await run(async () => {
      const body = { title: f.title, category_id: Number(f.category_id), description: f.description, brand: f.brand, reference: f.reference, condition: f.condition, ...(f.auto_price ? { auto_price: true, fiat_currency: f.fiat_currency, fiat_price: Number(f.fiat_price), fiat_promo: f.fiat_promo ? Number(f.fiat_promo) : null } : { price: Number(f.price), promo_price: f.promo_price ? Number(f.promo_price) : null }), attributes: Object.fromEntries(Object.entries(f.attributes).filter(([, v]) => v)), delivery_terms: f.delivery_terms, images: f.images, variants: f.variants.map(v => ({ id: v.id, label: v.label, stock: Number(v.stock) })) };
      const saved = await api(product ? `/merchant/products/${product.id}` : '/merchant/products', product ? 'PUT' : 'POST', body);
      if (publish) await api(`/merchant/products/${saved.id}/status`, 'POST', { status: 'published' });
    }, publish ? t('Produit publié') : t('Brouillon enregistré'));
    if (ok) { dispatchEvent(new Event('product-saved')); done(); }
  };
  const input = (k: 'title' | 'brand' | 'reference' | 'price' | 'promo_price', label: string, type = 'text') => <label className="block text-xs font-bold">{t(label)}<input type={type} step="any" min="0" readOnly={f.auto_price && type === 'number'} className="field mt-1" value={f[k]} onChange={e => set({ ...f, [k]: e.target.value })} /></label>;
  return (
    <form className="card grid gap-3 md:grid-cols-2" onSubmit={e => { e.preventDefault(); save(false); }}>
      {input('title', 'Nom du produit')}
      <label className="text-xs font-bold">{t('Catégorie')}<select required className="field mt-1" value={f.category_id || ''} onChange={e => set({ ...f, category_id: Number(e.target.value) })}><option value="">—</option>{cats.map(c => <option key={c.id} value={c.id}>{c.parent_id ? '↳ ' : ''}{c.name_fr}</option>)}</select></label>
      <PriceCalculator f={f} change={v => set(x => ({ ...x, ...v }))} />
      {input('price', 'Prix en Pi', 'number')}{input('promo_price', 'Prix promotionnel', 'number')}{input('brand', 'Marque')}{input('reference', 'Référence')}
      <label className="text-xs font-bold">{t('État')}<select className="field mt-1" value={f.condition} onChange={e => set({ ...f, condition: e.target.value })}><option value="new">{t('Neuf')}</option><option value="used">{t('Occasion')}</option><option value="refurbished">{t('Reconditionné')}</option></select></label>
      {['Couleur', 'Taille', 'Poids', 'Dimensions'].map(k => <label key={k} className="text-xs font-bold">{t(k)}<input className="field mt-1" value={f.attributes[k] ?? ''} onChange={e => set({ ...f, attributes: { ...f.attributes, [k]: e.target.value } })} /></label>)}
      <label className="text-xs font-bold md:col-span-2">{t('Description')}<textarea rows={5} className="field mt-1" value={f.description} onChange={e => set({ ...f, description: e.target.value })} /></label>
      <label className="text-xs font-bold md:col-span-2">{t('Conditions de livraison')}<textarea rows={2} className="field mt-1" value={f.delivery_terms} onChange={e => set({ ...f, delivery_terms: e.target.value })} /></label>
      <div className="md:col-span-2"><p className="text-xs font-bold">{t('Photos (8 maximum)')}</p>
        <input type="file" accept="image/*" multiple className="field mt-1" onChange={e => { const files = [...e.target.files ?? []]; run(async () => { for (const file of files.slice(0, 8 - f.images.length)) { const url = await uploadImage(file); set(x => ({ ...x, images: [...x.images, url] })); } }); e.target.value = ''; }} />
        <div className="mt-2 flex flex-wrap gap-2">{f.images.map(url => <button type="button" key={url} title={t('Retirer')} onClick={() => set({ ...f, images: f.images.filter(x => x !== url) })}><img src={url} alt="" className="size-20 rounded-xl object-cover" /></button>)}</div></div>
      <div className="space-y-2 md:col-span-2"><p className="text-xs font-bold">{t('Variantes et stock')}</p>
        <div className="flex gap-2 text-xs text-ink/60"><span className="flex-1">{t('Variante')}</span><span className="w-28">{t('Quantité en stock')}</span></div>
        {f.variants.map((v, i) => <div key={v.id ?? `n${i}`} className="flex gap-2">{(['label', 'stock'] as const).map(k => <input key={k} className={`field min-w-0 ${k === 'stock' ? '!w-28' : 'flex-1'}`} type={k === 'stock' ? 'number' : 'text'} min="0" aria-label={t(k === 'stock' ? 'Stock' : 'Variante')} placeholder={t('Ex. Noir, 42')} value={v[k]} onChange={e => set({ ...f, variants: f.variants.map((x, j) => j === i ? { ...x, [k]: k === 'stock' ? Number(e.target.value) : e.target.value } : x) })} />)}
          {f.variants.length > 1 && <button type="button" onClick={() => set({ ...f, variants: f.variants.filter((_, j) => j !== i) })}>✕</button>}</div>)}
        <button type="button" className="text-sm underline" onClick={() => set({ ...f, variants: [...f.variants, { label: '', stock: 1 }] })}>+ {t('Ajouter une variante')}</button></div>
      <button className="btn-soft" disabled={busy}>{t('Enregistrer en brouillon')}</button>
      <button type="button" className="btn-hot" disabled={busy} onClick={() => save(true)}>{t('Publier')}</button>
    </form>
  );
}
function Products() {
  const { data, error, reload } = useApi<any[]>('/merchant/products');
  const [edit, setEdit] = useState<any>(undefined);
  const { run } = useAction();
  useEffect(() => { addEventListener('prices-applied', reload); return () => removeEventListener('prices-applied', reload); }, []);
  if (edit !== undefined) return <><button className="btn-soft mb-3" onClick={() => setEdit(undefined)}>← {t('Retour')}</button><ProductForm product={edit} done={() => { setEdit(undefined); reload(); }} /></>;
  const set = (id: number, s: string) => run(() => api(`/merchant/products/${id}/status`, 'POST', { status: s })).then(reload);
  return (
    <div className="space-y-3">
      <button className="btn-hot" onClick={() => setEdit(null)}>+ {t('Ajouter un produit')}</button>
      <State data={data} error={error}>{() => data!.length ? <>{data!.map(p => <div key={p.id} className="card space-y-3">
        <div className="flex items-start gap-3">
          {p.images[0] && <img src={p.images[0]} alt="" className="size-16 shrink-0 rounded-xl object-cover" />}
          <div className="min-w-0 flex-1"><strong className="block break-words">{p.title}</strong>
            <p className="text-sm font-bold text-coral">{pi(p.price)}</p>
            {p.auto_price && <p className="text-xs text-ink/60">{p.auto_held ? '⏸' : '🔄'} {t(p.auto_held ? 'Prix automatique en pause' : 'Prix automatique')} · {Number(p.fiat_price).toLocaleString(lang)} {SYMBOL[p.fiat_currency]}</p>}
            <p className="text-xs">{t('Stock')} {p.variants.reduce((s: number, v: any) => s + v.stock, 0)} · {p.views} {t('vues')} · <span className="chip">{status(p.status)}</span></p></div>
        </div>
        <button className="btn w-full !py-2" onClick={() => setEdit(p)}>{t('Modifier le prix et le stock')}</button>
        <div className="flex items-center justify-between gap-3">
          {p.status !== 'blocked' ? <button className="btn-soft !py-1.5" onClick={() => set(p.id, p.status === 'published' ? 'draft' : 'published')}>{p.status === 'published' ? t('Retirer') : t('Publier')}</button> : <span />}
          <button className="text-xs underline" onClick={() => confirm(t('Archiver ce produit ?')) && set(p.id, 'archived')}>{t('Archiver')}</button>
        </div>
      </div>)}</> : <Empty>{t('Aucun produit. Ajoutez le premier.')}</Empty>}</State>
    </div>
  );
}

const NEXT: Record<string, [string, string]> = { paid: ['preparing', 'Accepter et préparer'], preparing: ['shipped', 'Marquer expédiée'], shipped: ['out_for_delivery', 'En cours de livraison'] };
function Ship({ send, busy }: { send: (body: { tracking?: string; proof?: string }) => void; busy: boolean }) {
  const [tracking, setTracking] = useState('');
  const [proof, setProof] = useState<string>();
  const { run } = useAction();
  return <div className="space-y-2 rounded-xl bg-cream p-2">
    <p className="text-xs font-bold">{t('Preuve d’envoi : numéro de suivi ou photo. À faire au plus tard 7 jours après le paiement.')}</p>
    <input className="field" maxLength={80} value={tracking} onChange={e => setTracking(e.target.value)} placeholder={t('Numéro de suivi')} aria-label={t('Numéro de suivi')} />
    <input type="file" accept="image/*" className="field" aria-label={t('Photo de l’envoi')} onChange={e => { const file = e.target.files?.[0]; if (file) run(async () => setProof(await uploadImage(file))); }} />
    {proof && <img src={proof} alt="" className="max-h-24 rounded-lg" />}
    <button className="btn" disabled={busy || (tracking.trim().length < 4 && !proof)} onClick={() => send({ tracking: tracking.trim() || undefined, proof })}>{t('Marquer expédiée')}</button>
  </div>;
}

function Orders() {
  const { data, error, reload } = useApi<any[]>('/merchant/orders');
  const { run, busy } = useAction();
  const move = (id: number, body: object) => run(() => api(`/merchant/orders/${id}/status`, 'POST', body)).then(reload);
  return <State data={data} error={error}>{() => data!.length ? <div className="space-y-3">{data!.map(o => <div key={o.id} className="card space-y-2 text-sm">
    <div className="flex justify-between"><strong>n° {o.id} · @{o.customer} · {date(o.created_at)}</strong><span className="chip">{status(o.status)}</span></div>
    {o.items.map((i: any, n: number) => <p key={n}>{i.quantity} × {i.title} {i.label} — {pi(i.price)}</p>)}
    <p className="text-ink/60">{o.address.name} · {o.address.phone} · {o.address.line}, {o.address.city}, {o.address.country}</p>
    <p>{t('Total')} {pi(Number(o.items_total) + Number(o.shipping_fee))} · {t('Commission')} {pi(o.commission)}</p>
    {['shipped', 'out_for_delivery'].includes(o.status) && <p className="rounded-xl bg-gold/20 p-2 font-bold">🔒 {t('Argent bloqué jusqu’à la signature du client. À la livraison, demandez-lui d’ouvrir « Gérer les commandes » et de signer l’accusé de réception devant vous.')}</p>}
    {o.receipt_signed_at && <p className="font-bold text-leaf">✍ {t('Accusé de réception signé le')} {new Date(o.receipt_signed_at).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' })}</p>}
    {o.status === 'preparing' && <Ship busy={busy} send={body => move(o.id, { status: 'shipped', ...body })} />}
    {o.status === 'disputed' || o.status === 'refunded' ? <Dispute subId={o.id} /> : null}
    <div className="flex flex-wrap gap-2">
      {NEXT[o.status] && NEXT[o.status][0] !== 'shipped' && <button className="btn" disabled={busy} onClick={() => move(o.id, { status: NEXT[o.status][0] })}>{t(NEXT[o.status][1])}</button>}
      {['paid', 'preparing'].includes(o.status) && <button className="btn-soft" onClick={() => { const reason = prompt(t('Motif du refus (le client sera remboursé par l’administration)')); if (reason) move(o.id, { status: 'refused', reason }); }}>{t('Refuser')}</button>}
      <button className="text-xs underline" onClick={() => { const reason = prompt(t('Que reprochez-vous à cet acheteur ? (10 caractères minimum)')); if (reason) run(() => api(`/merchant/orders/${o.id}/report-buyer`, 'POST', { reason }), t('Signalement envoyé')); }}>{t('Signaler l’acheteur')}</button>
    </div></div>)}</div> : <Empty>{t('Aucune commande pour le moment.')}</Empty>}</State>;
}

export const Stat = ({ label, value }: { label: string; value: string | number }) => <div className="card"><p className="text-xs text-ink/60">{t(label)}</p><p className="text-xl font-bold">{value}</p></div>;
function Locked({ pending }: { pending: number | string }) {
  if (!(Number(pending) > 0)) return null;
  return <div role="status" className="card space-y-1 border-2 border-gold text-sm"><p className="font-bold">🔒 {t('Argent bloqué')} : {pi(pending)}</p>
    <p>{t('Vos clients n’ont pas encore signé l’accusé de réception de ces commandes. L’argent passe dans votre solde disponible dès qu’ils confirment avoir reçu le colis.')}</p>
    <Link className="font-bold underline" to="/merchant/orders">{t('Voir les commandes concernées')}</Link></div>;
}
export const LEVEL_NAMES = { new: ['🌱', 'Nouveau vendeur'], confirmed: ['⭐', 'Vendeur confirmé'], expert: ['🏆', 'Vendeur expert'] } as const;
function Level() {
  const { data: l } = useApi<any>('/merchant/level');
  if (!l) return null;
  const [icon, name] = LEVEL_NAMES[l.level as keyof typeof LEVEL_NAMES];
  const next = l.level === 'new' ? l.steps.confirmed : l.level === 'confirmed' ? l.steps.expert : null;
  return <div className="card space-y-2 text-sm"><p className="text-lg font-bold">{icon} {t(name)}</p>
    <p>{t('Commandes en cours')} : <strong>{l.open}</strong> · {t('Note')} : <strong>{l.rating === null ? '—' : `★ ${l.rating.toFixed(1)} (${l.ratings})`}</strong></p>
    {next && <><div className="h-2 overflow-hidden rounded-full bg-sand"><div className="h-full bg-promo" style={{ width: `${Math.min(100, l.clients / next.clients * 100)}%` }} /></div>
      <p className="text-xs text-ink/60">{t('Niveau suivant')} : {Math.min(l.clients, next.clients)} / {next.clients} {t('clients différents ayant signé leur accusé')}, {t('avec une note d’au moins')} {next.rating} ★.</p></>}</div>;
}
function Overview() {
  const [by, setBy] = useState('day');
  const { data, error } = useApi<any>(`/merchant/stats?by=${by}`);
  const fin = useApi<any>('/merchant/finance').data;
  return <State data={data} error={error}>{() => {
    const c = data.counts, max = Math.max(1, ...data.series.map((s: any) => Number(s.revenue)));
    return <div className="space-y-4">
      {fin && <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Stat label="Revenus bruts" value={pi(fin.balance.gross)} /><Stat label="Commissions" value={pi(fin.balance.commissions)} /><Stat label="En attente de règlement" value={pi(fin.balance.pending)} /><Stat label="Solde disponible" value={pi(fin.balance.available)} /></div>}
      <Level />
      {fin && <Locked pending={fin.balance.pending} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[['Commandes', c.orders], ['En attente', c.waiting], ['En préparation', c.preparing], ['Expédiées', c.shipped], ['Livrées', c.delivered], ['Produits disponibles', c.available], ['Produits épuisés', c.out_of_stock]].map(([l, v]) => <Stat key={l} label={l} value={v} />)}</div>
      <div className="card"><div className="mb-3 flex flex-wrap justify-between gap-2"><h3 className="text-lg">{t('Ventes')}</h3><div className="flex gap-1">{[['day', 'Jour'], ['week', 'Semaine'], ['month', 'Mois'], ['year', 'Année']].map(([v, l]) => <button key={v} className={`chip ${by === v ? 'bg-ink text-cream' : ''}`} onClick={() => setBy(v)}>{t(l)}</button>)}</div></div>
        {data.series.length ? <div className="flex h-40 items-end gap-1">{data.series.map((s: any) => <div key={s.period} className="flex-1 rounded-t bg-leaf" style={{ height: `${(Number(s.revenue) / max) * 100}%` }} title={`${date(s.period)} : ${pi(s.revenue)}`} />)}</div> : <p className="text-sm text-ink/60">{t('Aucune vente pour le moment.')}</p>}</div>
      {data.products ? <div className="card overflow-x-auto"><h3 className="text-lg">{t('Produits les plus vendus et consultés')}</h3><table className="w-full text-sm"><thead><tr className="text-left text-ink/60"><th>{t('Produit')}</th><th>{t('Ventes')}</th><th>{t('Vues')}</th><th>{t('Conversion')}</th></tr></thead><tbody>{data.products.map((p: any) => <tr key={p.title}><td>{p.title}</td><td>{p.sales}</td><td>{p.views}</td><td>{p.conversion} %</td></tr>)}</tbody></table></div>
        : <Empty>{t('Les statistiques détaillées ne sont pas disponibles.')}</Empty>}
    </div>;
  }}</State>;
}
const KINDS: Record<string, string> = { sale: 'Vente', commission: 'Commission', release: 'Libération des fonds', payout: 'Reversement', adjustment: 'Ajustement' };
function Finance() {
  const { data, error } = useApi<any>('/merchant/finance');
  return <State data={data} error={error}>{() => <div className="space-y-3">
    <Locked pending={data.balance.pending} />
    <div className="card text-sm"><h3 className="text-lg">{t('Reversements reçus')}</h3>{data.payouts.map((p: any) => <p key={p.txid} className="break-all">{date(p.created_at)} · {pi(p.amount)} · {p.txid}</p>)}{!data.payouts.length && <p className="text-ink/60">{t('Aucun reversement.')}</p>}</div>
    <div className="card overflow-x-auto"><h3 className="text-lg">{t('Registre')}</h3><table className="w-full text-sm"><tbody>{data.entries.map((e: any, i: number) => <tr key={i} className="border-t border-sand"><td>{date(e.created_at)}</td><td>{t(KINDS[e.kind] ?? e.kind)}</td><td>{t(e.account === 'merchant_pending' ? 'En attente' : 'Disponible')}</td><td className="text-right">{pi(e.amount)}</td></tr>)}</tbody></table></div></div>}</State>;
}
function Inbox() {
  const reviews = useApi<any[]>('/merchant/reviews');
  const { run } = useAction();
  return <div className="grid gap-4 md:grid-cols-2">
    <div className="space-y-2"><h3 className="text-lg">{t('Messages')}</h3><Conversations path="/merchant/messages" to={m => `/chat/client/${m.customer_id}`} empty={t('Aucun message pour le moment.')} /></div>
    <div className="card space-y-2 text-sm"><h3 className="text-lg">{t('Avis clients')}</h3>{reviews.data?.map(r => <p key={r.id}>{'★'.repeat(r.rating)} {r.title} — {r.comment} {r.reply ? <em>↳ {r.reply}</em> : <button className="underline" onClick={() => { const reply = prompt(t('Votre réponse')); if (reply) run(() => api(`/merchant/reviews/${r.id}`, 'POST', { reply })).then(reviews.reload); }}>{t('Répondre')}</button>}</p>)}</div>
  </div>;
}

/** Rappelle au marchand où en est la validation de sa boutique. */
function Review() {
  const data = useApi<any>('/merchant/store').data;
  if (!data || data.verification === 'verified') return null;
  return <p className="rounded-xl bg-gold/20 p-3 text-sm font-bold">{data.review_note ? `${t('Boutique refusée')} : ${data.review_note}. ${t('Corrigez puis enregistrez à nouveau.')}` : t('Votre boutique attend la validation de l’administrateur. Elle sera visible ensuite.')}</p>;
}

const dollars = (n: number) => `${Number(Number(n).toPrecision(3)).toLocaleString(lang, { maximumFractionDigits: 6 })} $`;
function HeldPrices({ count, done }: { count: number; done: () => void }) {
  const { run, busy } = useAction();
  return (
    <div role="status" className="card space-y-2 border-2 border-promo">
      <p className="font-bold">⏸ {t('Prix automatiques en pause')} : {count}</p>
      <p className="text-sm">{t('Le cours de Pi a bougé de plus de 30 % d’un coup. Par sécurité, vos prix n’ont pas changé. Vérifiez le cours, puis décidez.')}</p>
      <button className="btn-hot" disabled={busy} onClick={() => run(() => api('/merchant/products/apply-rate', 'POST', {}), t('Prix mis à jour')).then(ok => { if (ok) { done(); dispatchEvent(new Event('prices-applied')); } })}>{t('Appliquer le nouveau cours')}</button>
    </div>
  );
}
function RateAlert() {
  const { data, reload } = useApi<any>('/merchant/rate-alert');
  useEffect(() => { addEventListener('product-saved', reload); return () => removeEventListener('product-saved', reload); }, []);
  const [closed, setClosed] = useState(() => { try { return localStorage.getItem('rate-alert'); } catch { return null; } });
  const a = data?.alert, held = data?.held ? <HeldPrices count={data.held} done={reload} /> : null;
  if (!a || closed === a.at) return held;
  const up = a.to > a.from;
  const close = () => { setClosed(a.at); try { localStorage.setItem('rate-alert', a.at); } catch { /* stockage indisponible */ } };
  return (<>{held}
    <div role="status" className="card space-y-2 border-2 border-promo">
      <p className="font-bold">{up ? '📈' : '📉'} {t(up ? 'Le cours de Pi a monté' : 'Le cours de Pi a baissé')} : {dollars(a.from)} → {dollars(a.to)} ({up ? '+' : '−'}{Math.round(Math.abs(a.to / a.from - 1) * 100)} %)</p>
      <p className="text-sm">{t(up ? 'Vos articles reviennent plus cher à vos clients. Vous pouvez baisser vos prix en Pi.' : 'Vos ventes vous rapportent moins. Vous pouvez augmenter vos prix en Pi.')}</p>
      <p className="text-xs text-ink/60">{t('Produits à revoir')} : {a.products}</p>
      <div className="flex flex-wrap gap-2"><Link className="btn-hot" to="/merchant/products" onClick={() => scrollTo(0, 0)}>{t('Mettre à jour mes prix')}</Link><button className="btn-soft" onClick={close}>{t('Garder mes prix')}</button></div>
    </div></>
  );
}
function Space() {
  const { me } = useSession();
  if (!me!.store && !me!.subscription) return <Become />;
  const tabs = [['', 'Tableau de bord'], ['products', 'Produits'], ['orders', 'Commandes'], ['finance', 'Revenus'], ['inbox', 'Messages et avis'], ['store', 'Ma boutique']];
  return (
    <div className="space-y-4">
      {!me!.subscription && <p className="card bg-coral/10 text-sm">{t('Accès marchand suspendu : votre boutique est masquée du marché. Vos données et vos commandes restent accessibles.')}</p>}
      {me!.subscription && <p className="chip bg-leaf !text-white">✓ {t('Marchand à vie')}</p>}
      <nav className="flex gap-2 overflow-x-auto">{tabs.map(([to, l]) => <NavLink key={to} end to={`/merchant/${to}`} className={({ isActive }) => `${isActive ? 'btn' : 'btn-soft'} shrink-0 !py-1.5`}>{t(l)}</NavLink>)}</nav>
      {!me!.store ? <StoreSettings /> : <><Review /><RateAlert />
      <Routes><Route index element={<Overview />} /><Route path="products" element={<Products />} /><Route path="orders" element={<Orders />} /><Route path="finance" element={<Finance />} /><Route path="inbox" element={<Inbox />} /><Route path="store" element={<StoreSettings />} /></Routes></>}
    </div>
  );
}
export const Merchant = () => <Guard><Space /></Guard>;
