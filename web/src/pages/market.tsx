import { LEVEL_NAMES } from './merchant.tsx';
import { Conversations } from '../inbox.tsx';
import { favorites, remember } from '../favorites.ts';
import { useState, type ReactNode, useEffect } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, useApi, useSession } from '../api.tsx';
import { date, lang, pi, t } from '../i18n.ts';
import { Empty, Grid, Guard, ProductCard, State, Verified, useAction, type Card } from '../ui.tsx';
import { zonesOf } from '../zones.ts';

const catName = (c: any) => (lang === 'fr' ? c.name_fr : c.name_en);

const TINTS = ['#fde8e3', '#e2f1ec', '#fdf1d6', '#e8e9f8', '#f9e3ef', '#e3f0fa'];
const CategoryTiles = ({ items }: { items: any[] }) => (
  <div className="grid grid-cols-4 gap-x-2 gap-y-4 sm:grid-cols-6 lg:grid-cols-8">
    {items.filter(c => !c.parent_id).map((c, i) => <Link key={c.id} to={`/market/${c.slug}`} className="group flex flex-col items-center gap-1.5 text-center">
      <span className="grid size-16 place-items-center rounded-full text-3xl shadow-sm transition group-hover:-translate-y-1 group-hover:shadow-md md:size-20 md:text-4xl" style={{ background: TINTS[i % TINTS.length] }}>{c.icon}</span>
      <span className="text-[11px] font-bold leading-tight md:text-xs">{catName(c)}</span></Link>)}
  </div>
);
const StoreRow = ({ items, quote }: { items: any[]; quote?: boolean }) => (
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
    {items.map(s => <Link key={s.slug} to={quote ? `/chat/${s.slug}?devis=1` : `/store/${s.slug}`} className="card flex items-center gap-3 transition hover:shadow-md">
      {s.logo_url ? <img src={s.logo_url} alt="" className="size-14 rounded-2xl object-cover" /> : <span className="grid size-14 place-items-center rounded-2xl bg-ink font-display text-2xl text-cream">{s.name[0]}</span>}
      <span className="min-w-0"><strong className="block truncate">{s.name}</strong><span className="block text-xs text-ink/60">{t(s.city)}, {t(s.country)}</span><Verified v={s.verification} /></span></Link>)}
  </div>
);
/** Pictogrammes en relief des raccourcis, sur une grille de 32. */
const ICON: Record<string, ReactNode> = {
  cats: <>{[[3, 3, '#ff4d6d'], [17, 3, '#ffc9d2'], [3, 17, '#ff4d6d'], [17, 17, '#f5003d']].map(([x, y, c]) => <g key={`${x}-${y}`}>
    <rect x={Number(x) + 1} y={Number(y) + 1.500} width="12" height="12" rx="2.500" fill={c === '#ffc9d2' ? '#ff9db0' : '#b8002e'} /><rect x={x as number} y={y as number} width="12" height="12" rx="2.500" fill={c as string} />
    <path d={`M${Number(x) + 2.500} ${Number(y) + 2.500}h6`} stroke="#fff" strokeOpacity=".55" strokeWidth="1.400" strokeLinecap="round" /></g>)}</>,
  quote: <>
    {/* Grand cercle, cercle intérieur et point central, avec la fléchette plantée au milieu */}
    <circle cx="18" cy="18" r="13" fill="#b8002e" /><circle cx="17" cy="17" r="13" fill="#f5003d" /><circle cx="17" cy="17" r="9.500" fill="#fff" />
    <circle cx="17" cy="17" r="6.500" fill="#f5003d" /><circle cx="17" cy="17" r="3.800" fill="#fff" /><circle cx="17" cy="17" r="1.800" fill="#b8002e" />
    <path d="M16.500 16.500 6 6" stroke="#5c0a2e" strokeWidth="1.800" strokeLinecap="round" />
    <path d="M8.500 8.500 7.800 3.500 4.500 1 4 4 1 4.500 3.500 7.800z" fill="#ffc21f" stroke="#c8890f" strokeWidth=".6" strokeLinejoin="round" />
  </>,
  sell: <>
    {/* Boutique : toit, auvent rayé festonné, vitrine et porte */}
    <rect x="5" y="13" width="22" height="16" rx="1" fill="#ffd9df" /><rect x="5" y="27" width="22" height="3" rx="1" fill="#b8002e" />
    <rect x="8" y="18" width="7" height="6" rx=".8" fill="#fff" stroke="#f5003d" strokeWidth="1" /><path d="M18 27v-8.500a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1V27z" fill="#f5003d" /><circle cx="22.500" cy="22.500" r=".8" fill="#fff" />
    <path d="M6 3h20l4 9H2z" fill="#f5003d" />
    <path d="M10.800 3 9 12h4.700l.7-9zM17.600 3l.7 9H23l-1.800-9z" fill="#fff" />
    <path d="M2 12h28c0 2.200-1.600 3.700-3.500 3.700S23 14.200 23 12c0 2.200-1.600 3.700-3.500 3.700S16 14.200 16 12c0 2.200-1.600 3.700-3.500 3.700S9 14.200 9 12c0 2.200-1.600 3.700-3.500 3.700S2 14.200 2 12z" fill="#d6003a" />
  </>,
  box: <><path d="M5 10 16 4l11 6v13l-11 6-11-6z" fill="#f5003d" /><path d="M16 16v13l11-6V10z" fill="#b8002e" /><path d="m5 10 11 6 11-6-11-6z" fill="#ffc9d2" /><path d="m10.500 7 11 6v5l-3-1.500v-4.800L8 8.300z" fill="#ffc21f" /></>,
};
const SHORTCUTS: [string, string, string][] = [['cats', 'Explorer par catégories', '/markets'], ['quote', 'Demander un devis', '/stores?devis=1'], ['sell', 'Vendre sur Agora Mundo', '/become-merchant'], ['box', 'Suivre mes commandes', '/orders']];

/** Bouton flottant vers l'assistance : il s'efface pendant le défilement et revient à l'arrêt. */
function HelpButton() {
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => { setMoving(true); clearTimeout(timer); timer = setTimeout(() => setMoving(false), 600); };
    addEventListener('scroll', onScroll, { passive: true });
    return () => { removeEventListener('scroll', onScroll); clearTimeout(timer); };
  }, []);
  return <Link to="/assistance" className={`fixed right-2 top-[238px] z-30 flex items-center gap-1.5 rounded-full bg-[#ff007f] py-0.5 pl-0.5 pr-2.5 text-[11px] font-bold text-white shadow-md transition-all duration-300 ${moving ? 'pointer-events-none translate-x-24 opacity-0' : ''}`}>
    <span className="grid size-6 place-items-center rounded-full bg-white text-[#ff007f]"><svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H5a1 1 0 0 1-1-1zM20 14h-3v5h2a1 1 0 0 0 1-1zM18 19c0 1.500-2 2.500-5 2.500" /></svg></span>{t('Aide')}</Link>;
}

export function Home() {
  const [ids] = useState(favorites);
  const fav = useApi<any>(ids.length ? `/products?ids=${ids.join(',')}` : null).data;
  const all = useApi<any>('/products?sort=new');
  // Les favoris gardent l'ordre des visites et ne sont pas répétés plus bas.
  const mine: Card[] = ids.map(id => fav?.items.find((p: Card) => p.id === id)).filter(Boolean);
  return (
    <div className="-mx-3 -mt-3 space-y-2">
      <nav className="no-scrollbar flex gap-1 overflow-x-auto px-3 py-2">
        {SHORTCUTS.map(([icon, label, to]) => <Link key={to} to={to} className="flex h-[52px] w-[132px] shrink-0 items-center gap-2 rounded bg-white px-2.5">
          <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">{ICON[icon]}</svg><strong className="text-[11px] leading-tight">{t(label)}</strong></Link>)}
      </nav>
      {mine.length > 0 && <section className="mx-2 rounded-xl bg-white px-3 py-2 shadow-sm shadow-[#ffe1ec]/50">
        <h2 className="mb-1.5 text-[14px] leading-tight">{t('Vos favoris')}</h2>
        <div className="no-scrollbar -mx-3 flex gap-1 overflow-x-auto px-3">{mine.map(p => <Link key={p.id} to={`/store/${p.store_slug}?produit=${p.id}`} className="w-[108px] shrink-0">
          <span className="block size-[108px] overflow-hidden rounded bg-cream">{p.image && <img src={p.image} alt={p.title} loading="lazy" className="size-full object-cover" />}</span>
          <strong className="mt-1 block truncate text-[12px] leading-tight">{pi(p.promo_price ?? p.price)}</strong></Link>)}</div>
      </section>}
      <HelpButton />
      <State data={all.data} error={all.error}>{() => {
        const rest: Card[] = all.data.items.filter((p: Card) => !mine.some(m => m.id === p.id));
        return (rest.length > 0 || !mine.length) && <section className="mx-2 rounded-xl bg-white px-2 py-2 shadow-sm shadow-[#ffe1ec]/50">
          {rest.length ? <Grid items={rest} /> : <div className="space-y-3 rounded-lg p-6 text-center shine-gold">
            <h3 className="text-base">{t('Les premières boutiques arrivent')}</h3>
            <p className="text-[13px]">{t('Ouvrez la vôtre et soyez visible dès le premier jour.')}</p>
            <Link className="btn-hot" to="/become-merchant">{t('Devenir marchand')}</Link></div>}
          {all.data.more && <Link className="btn-soft mt-3 w-full" to="/search?sort=new&page=2">{t('Voir plus de produits')}</Link>}
        </section>;
      }}</State>
    </div>
  );
}

export function World() {
  const { data, error } = useApi<any[]>('/stores');
  return <div className="space-y-3"><h1 className="text-xl">{t('Boutiques par pays')}</h1><State data={data} error={error}>{() => {
    const countries = [...new Set(data!.map(s => s.country as string))].sort((a, b) => a.localeCompare(b));
    return countries.length ? <div className="grid gap-2">{countries.map(c => <Link key={c} to={`/search?country=${encodeURIComponent(c)}`} className="card flex justify-between"><strong>{c}</strong><span className="text-sm text-ink/60">{data!.filter(s => s.country === c).length} {t('boutique(s)')} ›</span></Link>)}</div>
      : <Empty>{t('Aucune boutique pour le moment.')}</Empty>;
  }}</State></div>;
}

export function Markets() {
  const { data, error } = useApi<any[]>('/categories');
  return <div className="space-y-4"><h1 className="text-3xl">{t('Les marchés')}</h1><State data={data} error={error}>{() => <CategoryTiles items={data!} />}</State></div>;
}

export function Browse() {
  const { category } = useParams();
  const [params, setParams] = useSearchParams();
  const query = new URLSearchParams(params);
  if (category) query.set('category', category);
  const { data, error } = useApi<any>(`/products?${query}`);
  const cats = useApi<any[]>('/categories').data ?? [];
  const current = cats.find(c => c.slug === category);
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); v ? n.set(k, v) : n.delete(k); if (k !== 'page') n.delete('page'); setParams(n, { replace: true }); };
  return (
    <div className="space-y-4">
      <h1 className="text-3xl">{current ? `${current.icon} ${t('Marché')} · ${catName(current)}` : `${t('Résultats')} ${params.get('q') ? `« ${params.get('q')} »` : ''}`}</h1>
      <div className="flex flex-wrap gap-2">{cats.filter(c => c.parent_id && c.parent_id === current?.id).map(c => <Link className="chip" key={c.id} to={`/market/${c.slug}`}>{catName(c)}</Link>)}</div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <select className="field" value={params.get('sort') ?? 'new'} onChange={e => set('sort', e.target.value)} aria-label={t('Classement')}>
          {[['new', 'Nouveautés'], ['popular', 'Popularité'], ['price_asc', 'Prix croissant'], ['price_desc', 'Prix décroissant'], ['rating', 'Évaluations']].map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
        </select>
        {[['min', 'Prix min'], ['max', 'Prix max'], ['country', 'Pays']].map(([k, l]) => <input key={k} className="field" type={k === 'country' ? 'text' : 'number'} min="0" defaultValue={params.get(k) ?? ''} placeholder={t(l)} onBlur={e => set(k, e.target.value)} />)}
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={!!params.get('available')} onChange={e => set('available', e.target.checked ? '1' : '')} />{t('Disponibles')}</label>
      </div>
      <State data={data} error={error}>{() => <>
        {data.items.length ? <Grid items={data.items} /> : <Empty>{t('Aucun produit ne correspond pour le moment.')}</Empty>}
        <div className="flex justify-center gap-2">
          {data.page > 1 && <button className="btn-soft" onClick={() => set('page', String(data.page - 1))}>← {t('Précédent')}</button>}
          {data.more && <button className="btn-soft" onClick={() => set('page', String(data.page + 1))}>{t('Suivant')} →</button>}
        </div>
      </>}</State>
    </div>
  );
}

export function Product() {
  const { id } = useParams();
  const { data: p, error, reload } = useApi<any>(`/products/${id}`);
  const { me, login, toast } = useSession();
  const { busy, run } = useAction();
  const nav = useNavigate();
  const [variant, setVariant] = useState<number>();
  const [photo, setPhoto] = useState(0);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const signed = async (fn: () => Promise<unknown>, done?: string) => (me || await login()) ? run(fn, done) : false;
  const share = async () => {
    try { if (navigator.share) return await navigator.share({ title: p.title, url: location.href }); await navigator.clipboard.writeText(location.href); toast(t('Lien copié')); }
    catch (e: any) { if (e.name !== 'AbortError') prompt(t('Copiez ce lien'), location.href); }
  };
  const more = useApi<any>(p ? `/products?store=${p.store_slug}` : null).data;
  useEffect(() => { if (p?.id) remember(Number(p.id)); }, [p?.id]);
  useEffect(() => { setPhoto(0); setVariant(undefined); window.scrollTo(0, 0); }, [id]);
  return (
    <State data={p} error={error}>{() => {
      const v = p.variants.find((x: any) => x.id === variant) ?? p.variants.find((x: any) => x.stock > 0) ?? p.variants[0];
      const own = !!me?.store && me.store.slug === p.store_slug, soldOut = !v || v.stock < 1;
      const add = () => signed(() => api('/cart', 'PUT', { variantId: v.id, quantity: 1 }), t('Ajouté au panier'));
      // Le propriétaire voit la même barre que ses clients, mais ne peut pas s'acheter à lui-même.
      const mine = () => toast(t('Ceci est votre produit : ces boutons servent à vos clients.'));
      const price = Number(p.promo_price ?? p.price), off = p.promo_price ? Math.round((1 - price / Number(p.price)) * 100) : 0;
      const others: Card[] = (more?.items ?? []).filter((x: Card) => x.id !== p.id).slice(0, 8);
      return (
        <div className="mx-auto max-w-2xl space-y-3 pb-24">
          <div className="relative -mx-3 -mt-3 bg-white">
            <div key={p.id} className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto" onScroll={e => setPhoto(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
              {p.images.map((src: string) => <img key={src} src={src} alt={p.title} className="aspect-square w-full shrink-0 snap-center object-cover" />)}
              {!p.images.length && <div className="aspect-square w-full bg-cream" />}
            </div>
            <button className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-white text-xl shadow-md" onClick={share} aria-label={t('Partager')}>↗</button>
            {p.images.length > 0 && <span className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-ink/50 bg-white px-4 py-1 text-xs font-medium">{t('Photos')} {photo + 1}/{p.images.length}</span>}
          </div>
          {off > 0 && <div className="!mt-0 -mx-3 flex items-stretch bg-gradient-to-r from-[#fff0f2] to-[#ffc9d2]">
            <strong className="rounded-r-xl bg-gradient-to-br from-[#ff4d6d] to-[#f5003d] px-5 py-3 text-2xl italic tracking-tight text-white">PROMO</strong>
            <span className="flex flex-1 items-center px-4 text-sm font-bold text-[#5c0a2e]">−{off} % {t('sur ce produit')}</span>
          </div>}
          {!soldOut && <span className="inline-block rounded bg-[#e8eefc] px-3 py-1 text-[13px] font-bold text-[#0b2a6f]">{t('En stock')}</span>}
          <div className="rounded-xl bg-[#f7f7f8] p-4">
            {off > 0 && <span className="mb-1 inline-block rounded bg-[#f5103c] px-2 py-0.5 text-xs font-medium text-white">−{off} %</span>}
            <p className="flex items-baseline gap-2"><strong className="text-[28px] leading-tight">{pi(price)}</strong>{p.promo_price && <s className="text-sm text-ink/40">{pi(p.price)}</s>}</p>
            <p className="text-sm">{soldOut ? t('Épuisé') : `${t('Min. : 1 pièce')} · ${v.stock} ${t('disponible(s)')}`}</p>
          </div>
          <h1 className="text-lg leading-snug">{p.title}</h1>
          <p className="text-sm text-ink/60">{p.rating_count > 0 ? `★ ${Number(p.rating).toFixed(1)} (${p.rating_count})` : t('Aucun avis pour le moment.')}{p.sales > 0 && ` · ${p.sales} ${t('vendu(s)')}`}</p>
          {p.variants.some((x: any) => x.label) && <div className="flex flex-wrap gap-2">{p.variants.filter((x: any) => x.label).map((x: any) => <button key={x.id} onClick={() => setVariant(x.id)} className={x.id === v.id ? 'btn !py-1.5' : 'btn-soft !py-1.5'}>{x.label}</button>)}</div>}
          <Link to={`/store/${p.store_slug}`} className="card flex items-center gap-3">
            {p.logo_url ? <img src={p.logo_url} alt="" className="size-12 rounded-xl object-cover" /> : <span className="grid size-12 place-items-center rounded-xl bg-ink font-bold text-cream">{p.store_name[0]}</span>}
            <span className="min-w-0 flex-1"><strong className="block truncate">{p.store_name}</strong><span className="block text-xs text-ink/60">{t(p.city)}, {t(p.country)}</span><Verified v={p.verification} /></span><span>›</span>
          </Link>
          <div className="card space-y-1 text-sm"><h3 className="text-lg">{t('Zones de livraison')}</h3>
            {zonesOf(p).map((z, i) => <p key={i} className="flex justify-between gap-3"><span>{z.city ? `${t(z.city)}, ` : ''}{t(z.country)}{z.delay && ` · ${z.delay}`}</span><strong className="shrink-0">{pi(z.fee)}</strong></p>)}
            <p className="whitespace-pre-line pt-1 text-ink/60">{p.delivery_terms || p.shipping_policy}</p><p className="whitespace-pre-line text-ink/60">{p.return_policy}</p></div>
          <div className="card space-y-2 text-sm">
            <p className="whitespace-pre-line">{p.description}</p>
            <dl className="grid grid-cols-2 gap-1">{[[t('Marque'), p.brand], [t('Référence'), p.reference], [t('État'), t(p.condition === 'new' ? 'Neuf' : p.condition === 'used' ? 'Occasion' : 'Reconditionné')], ...Object.entries(p.attributes)].filter(([, x]) => x).map(([k, x]) => <div key={k as string} className="contents"><dt className="text-ink/60">{k as string}</dt><dd>{x as string}</dd></div>)}</dl>
          </div>
          <section className="space-y-3">
            <h2 className="text-2xl">{t('Avis clients')}</h2>
            {p.reviews.map((r: any) => <div key={r.created_at} className="card text-sm"><strong>{'★'.repeat(r.rating)}</strong> @{r.username} · {date(r.created_at)}<p>{r.comment}</p>{r.reply && <p className="mt-2 border-l-4 border-leaf pl-3">{r.reply}</p>}</div>)}
            {me && !own && <form className="card flex flex-wrap gap-2" onSubmit={async e => { e.preventDefault(); if (await run(() => api(`/products/${p.id}/reviews`, 'POST', { rating, comment }), t('Merci pour votre avis'))) reload(); }}>
              <select className="field !w-24" value={rating} onChange={e => setRating(Number(e.target.value))} aria-label={t('Note')}>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} ★</option>)}</select>
              <input className="field !w-auto flex-1" value={comment} onChange={e => setComment(e.target.value)} placeholder={t('Votre avis (après livraison)')} /><button className="btn" disabled={busy}>{t('Publier')}</button>
            </form>}
            <button className="text-xs text-ink/50 underline" onClick={() => { const reason = prompt(t('Pourquoi signaler ce produit ?')); if (reason) signed(() => api(`/products/${p.id}/report`, 'POST', { reason }), t('Signalement envoyé')); }}>{t('Signaler ce produit')}</button>
          </section>
          {others.length > 0 && <section className="space-y-2"><h2 className="text-lg">{t('Autres produits de ce vendeur')}</h2>
            <Grid items={others} /></section>}
          <div className="fixed inset-x-0 bottom-0 z-40 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_14px_rgba(0,0,0,0.08)]">
            <div className="mx-auto flex max-w-2xl items-center gap-2.5 px-3 py-2.5">
              {(() => {
                const chat = <><svg viewBox="0 0 24 24" className="mx-auto size-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h18v13h-8l-4 4v-4H3zM7.500 9h9M7.500 12.500h6" /></svg>{t('Discuter en ligne')}</>;
                const cls = 'w-[76px] shrink-0 text-center text-[11px] leading-tight';
                return own ? <button className={cls} onClick={mine}>{chat}</button> : <Link to={`/chat/${p.store_slug}?p=${encodeURIComponent(p.title)}`} className={cls}>{chat}</Link>;
              })()}
              <button className="h-12 flex-1 rounded-full border border-ink bg-white px-2 text-[14px] font-bold leading-tight disabled:opacity-40" disabled={!own && (busy || soldOut)} onClick={own ? mine : add}>{t('Ajouter au panier')}</button>
              <button className="h-12 flex-1 rounded-full bg-promo px-2 text-[14px] font-bold leading-tight text-white disabled:opacity-40" disabled={!own && (busy || soldOut)} onClick={own ? mine : async () => { if (await add()) nav('/cart'); }}>{t('Passer la commande')}</button>
            </div>
          </div>
        </div>
      );
    }}</State>
  );
}

export function Stores() {
  const { data, error } = useApi<any[]>('/stores');
  const quote = !!useSearchParams()[0].get('devis');
  return <div className="space-y-4"><h1 className="text-xl">{t(quote ? 'Demander un devis' : 'Boutiques')}</h1>{quote && <p className="text-sm text-ink/60">{t('Choisissez une boutique et décrivez-lui ce que vous cherchez.')}</p>}<State data={data} error={error}>{() => data!.length ? <StoreRow items={data!} quote={quote} /> : <Empty>{t('Aucune boutique pour le moment.')}</Empty>}</State></div>;
}

export function Store() {
  const { slug } = useParams();
  const chosenId = Number(useSearchParams()[0].get('produit'));
  useEffect(() => { remember(chosenId); }, [chosenId]);
  const { data: s, error } = useApi<any>(`/stores/${slug}`);
  const items = useApi<any>(`/products?store=${slug}`).data?.items as Card[] | undefined;
  const chosen = useApi<any>(chosenId ? `/products/${chosenId}` : null).data;
  const { me } = useSession();
  const others = items?.filter(p => p.id !== chosen?.id);
  return (
    <State data={s} error={error}>{() => (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          {s.logo_url ? <img src={s.logo_url} alt="" className="size-14 rounded-2xl object-cover" /> : <span className="grid size-14 place-items-center rounded-2xl bg-ink font-display text-2xl text-cream">{s.name[0]}</span>}
          <div className="min-w-0 flex-1"><h1 className="truncate text-2xl">{s.name}</h1><p className="text-xs text-ink/60">{t(s.city)}, {t(s.country)}{s.rating && ` · ★ ${Number(s.rating).toFixed(1)} (${s.ratings})`}</p><p className="text-xs font-bold">{LEVEL_NAMES[s.level as keyof typeof LEVEL_NAMES][0]} {t(LEVEL_NAMES[s.level as keyof typeof LEVEL_NAMES][1])}{s.clients > 0 && ` · ${s.clients} ${t('client(s) livré(s)')}`}</p><Verified v={s.verification} /></div>
          {me?.store?.slug !== s.slug && <Link className="btn-soft !px-3 !py-2" to={`/chat/${s.slug}`}>💬 {t('Discuter')}</Link>}
        </div>
        {chosen && chosen.store_slug === slug && <Link to={`/product/${chosen.id}`} className="block overflow-hidden rounded-xl ring-2 ring-gold">
          {chosen.images[0] && <img src={chosen.images[0]} alt={chosen.title} className="aspect-[4/3] w-full bg-cream object-contain" />}
          <span className="flex items-center gap-3 p-3"><span className="min-w-0 flex-1"><strong className="block text-xl">{pi(chosen.promo_price ?? chosen.price)}</strong><span className="line-clamp-2 text-sm">{chosen.title}</span></span><span className="btn-hot shrink-0 !px-4">{t('Voir')} →</span></span>
        </Link>}
        {others?.length ? <section className="space-y-2"><h2 className="text-lg">{t(chosen ? 'Autres produits de ce vendeur' : 'Produits de ce vendeur')}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">{others.map(p => <ProductCard key={p.id} p={p} to={`/product/${p.id}`} />)}</div></section>
          : items && !chosen && <Empty>{t('Aucun produit publié.')}</Empty>}
        {s.description && <p className="text-sm">{s.description}</p>}
        <div className="card space-y-2 text-sm">
          <div><strong>{t('Zones de livraison')}</strong>{zonesOf({ ...s, shipping_fee: 0 }).map((z, i) => <p key={i}>{z.city ? `${t(z.city)}, ` : ''}{t(z.country)}{z.delay && ` · ${z.delay}`}{s.delivery_zones.length > 0 && ` · ${pi(z.fee)}`}</p>)}</div>
          {[['À propos', s.about], ['Adresse', s.address], ['Contact', s.contact], ['Politique de livraison', s.shipping_policy], ['Politique de retour', s.return_policy]].filter(([, v]) => v).map(([k, v]) => <div key={k}><strong>{t(k)}</strong><p className="whitespace-pre-line">{v}</p></div>)}</div>
      </div>
    )}</State>
  );
}

export function Messages() {
  const { me } = useSession();
  return <Guard><div className="space-y-3"><h1 className="text-2xl">{t('Messages')}</h1>
    <Link to="/assistance" className="card flex items-center gap-3"><img src="/icon-192.png" alt="" className="size-12 rounded-full object-cover" /><span className="min-w-0 flex-1"><strong className="block">{t('Assistance Agora Mundo')}</strong><span className="block truncate text-sm text-ink/60">{t('Plaintes, avis et préoccupations')}</span></span></Link>
    {me?.store && <><h2 className="text-base">{t('Mes clients')}</h2><Conversations path="/merchant/messages" to={m => `/chat/client/${m.customer_id}`} empty={t('Aucun message pour le moment.')} /><h2 className="pt-2 text-base">{t('Mes achats')}</h2></>}
    <Conversations path="/messages" to={m => `/chat/${m.slug}`} empty={t('Aucun message. Écrivez à un vendeur depuis sa boutique.')} />
  </div></Guard>;
}
