import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, useSession } from './api.tsx';
import { pi, t } from './i18n.ts';

export const State = ({ data, error, children }: { data: unknown; error?: string; children: () => ReactNode }) =>
  error ? <p className="card text-coral">{error}</p> : data === undefined ? <div className="h-40 animate-pulse rounded-2xl bg-sand/60" /> : <>{children()}</>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="card py-10 text-center text-sm text-ink/60">{children}</p>;
export const Verified = ({ v }: { v: string }) => v === 'verified' ? <span className="chip bg-promo text-white">✓ {t('Vérifiée')}</span> : <span className="chip">{t('Non vérifiée')}</span>;

export function Guard({ children }: { children: ReactNode }) {
  const { me, login } = useSession();
  return me ? <>{children}</> : (
    <div className="card mx-auto max-w-md space-y-3 py-10 text-center">
      <h2 className="text-2xl">{t('Connectez-vous avec Pi')}</h2>
      <p className="text-sm text-ink/60">{t('Gratuit pour les clients. Aucun mot de passe à créer.')}</p>
      <button className="btn" onClick={login}>{t('Se connecter')}</button>
    </div>
  );
}

/** Exécute une action serveur et affiche son résultat. */
export function useAction() {
  const { toast } = useSession();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try { await fn(); if (done) toast(done); return true; }
    catch (e: any) { toast(e.message); return false; }
    finally { setBusy(false); }
  };
  return { busy, run };
}

export interface Card { sales: number; country: string; city: string; since: number; id: number; title: string; price: string; promo_price: string | null; rating: string; rating_count: number; store_name: string; store_slug: string; verification: string; image: string | null; stock: number; only_variant: number | null }

/** Carte produit à la manière des grandes places de marché : photo, titre, prix, puis les détails réels. */
/** Par défaut, on entre dans la galerie du vendeur ; depuis la galerie, on ouvre la fiche. */
export function ProductCard({ p, to = `/store/${p.store_slug}?produit=${p.id}` }: { p: Card; to?: string }) {
  const price = Number(p.promo_price ?? p.price);
  const off = p.promo_price ? Math.round((1 - price / Number(p.price)) * 100) : 0;
  return (
    <article className="min-w-0 overflow-hidden rounded-lg bg-white">
      <Link to={to} className="block">
        <span className="block aspect-square overflow-hidden rounded-lg bg-cream">{p.image && <img src={p.image} alt={p.title} loading="lazy" className="size-full object-cover" />}</span>
        <span className="block px-0.5 pb-1 pt-1 leading-[1.25]">
          <span className="line-clamp-2 text-[12px]">{p.title}</span>
          <span className="flex flex-wrap items-baseline gap-x-1"><strong className="text-[13.5px]">{pi(price)}</strong>{p.promo_price && <s className="text-[10px] text-ink/40">{pi(p.price)}</s>}{off > 0 && <span className="text-[10px] font-bold text-promo">{t('Promo')} −{off} %</span>}</span>
          <span className="block text-[10px] text-ink/60">{p.rating_count > 0 && `★ ${Number(p.rating).toFixed(1)} (${p.rating_count}) · `}{p.stock < 1 ? t('Épuisé') : t('Min. : 1 pièce')}{p.sales > 0 && ` · ${p.sales} ${t('vendu(s)')}`}</span>
          <span className="block truncate text-[10px] text-ink/50">{p.verification === 'verified' && <strong className="text-promo">✓ {t('Vérifiée')} · </strong>}{p.store_name} · {t(p.country)}</span>
        </span>
      </Link>
    </article>
  );
}
export const Grid = ({ items }: { items: Card[] }) => <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">{items.map(p => <ProductCard key={p.id} p={p} />)}</div>;

/** Réduit la photo dans le navigateur avant envoi. */
/** Image réduite en JPEG, en base64, sous la limite du serveur. */
export async function encodeImage(file: File, size = 1200): Promise<string> {
  const bmp = await createImageBitmap(file);
  let quality = 0.85, data = '';
  for (let i = 0; i < 6; i++) {
    const k = Math.min(1, size / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    data = c.toDataURL('image/jpeg', quality).split(',')[1];
    if (data.length < 800_000) break;
    size *= 0.8; quality -= 0.08;
  }
  return data;
}
export async function uploadImage(file: File): Promise<string> {
  const data = await encodeImage(file);
  return (await api<{ url: string }>('/media', 'POST', { data })).url;
}
