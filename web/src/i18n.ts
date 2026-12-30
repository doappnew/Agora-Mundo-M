// La clé est la phrase française ; ajouter une langue = ajouter un dictionnaire.
import en from './en.json';
const dictionaries: Record<string, Record<string, string>> = { en };
export const lang = (() => { try { return localStorage.getItem('lang') ?? (navigator.language.startsWith('fr') ? 'fr' : 'en'); } catch { return 'fr'; } })();
export const t = (s: string) => dictionaries[lang]?.[s] ?? s;
export function setLang(l: string) { try { localStorage.setItem('lang', l); } catch { /* stockage indisponible */ } location.reload(); }
export const pi = (n: number | string) => `${Number(n).toLocaleString(lang, { maximumFractionDigits: 7 })} Pi`;
export const date = (d: string) => new Date(d).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' });
export const STATUS: Record<string, string> = {
  pending_payment: 'En attente de paiement', paid: 'Paiement confirmé', preparing: 'En préparation', shipped: 'Expédiée',
  out_for_delivery: 'En cours de livraison', delivered: 'Livrée', cancelled: 'Annulée', disputed: 'En litige', refunded: 'Remboursée',
  draft: 'Brouillon', published: 'Publié', blocked: 'Bloqué', created: 'Créé', approved: 'Approuvé', completed: 'Terminé', needs_review: 'À examiner',
};
export const status = (s: string) => t(STATUS[s] ?? s);
