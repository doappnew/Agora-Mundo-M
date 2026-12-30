/** Accès au SDK Pi côté navigateur : chargement, initialisation et connexion. */
import { t } from './i18n.ts';

declare global { interface Window { Pi?: any } }

const loadedAt = Date.now();
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Le SDK ne doit être initialisé qu'une fois. */
let initialised = false;
export function initPi() {
  if (initialised || !window.Pi) return;
  window.Pi.init({ version: '2.0' });
  initialised = true;
}

/** Attend que le SDK soit chargé. Faux s'il n'arrive pas. */
export async function waitForPi(ms = 6000) {
  for (const end = Date.now() + ms; !window.Pi && Date.now() < end;) await sleep(250);
  return !!window.Pi;
}

/** Texte brut d'une erreur du SDK, sans aucune longue suite pouvant être un jeton. */
export function errorDetail(e: any): string {
  let text: unknown = typeof e === 'string' ? e : e?.message || e?.error;
  if (typeof text !== 'string') try { text = JSON.stringify(text ?? e); } catch { text = String(e); }
  return String(text).replace(/[A-Za-z0-9_\-.]{32,}/g, '…').slice(0, 120);
}

export class PiError extends Error { constructor(message: string, readonly detail: string) { super(message); } }

async function authenticateOnce(onIncomplete: (p: any) => void, scopes: string[] = ['username']) {
  initPi();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Hors de Pi Browser, le SDK ne répond jamais : on n'attend pas indéfiniment.
    return await Promise.race<any>([
      window.Pi.authenticate(scopes, onIncomplete),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(t('Pi n’a pas répondu. Ouvrez l’application dans Pi Browser.'))), 60_000); }),
    ]);
  } finally { clearTimeout(timer); }
}

export async function piAuthenticate(onIncomplete: (p: any) => void, scopes: string[] = ['username']) {
  if (!(await waitForPi())) throw new PiError(t('Ouvrez l’application dans Pi Browser pour vous connecter.'), 'SDK absent');
  try {
    try { return await authenticateOnce(onIncomplete, scopes); }
    catch (e) {
      // Juste après le chargement, Pi Browser n'est pas toujours prêt : une seule nouvelle tentative.
      if (Date.now() - loadedAt >= 3000) throw e;
      await sleep(2000);
      return await authenticateOnce(onIncomplete, scopes);
    }
  } catch (e) {
    const detail = errorDetail(e);
    console.warn('Pi.authenticate:', detail);
    throw new PiError(`${t('Connexion refusée par Pi')} : ${detail}`, detail);
  }
}

/** Droit « paiements », demandé seulement au moment de payer. */
export async function piAuthorisePayments(onIncomplete: (p: any) => void) {
  try { return await piAuthenticate(onIncomplete, ['username', 'payments']); }
  catch (e) {
    const detail = e instanceof PiError ? e.detail : errorDetail(e);
    throw new PiError(t('Les paiements Pi ne sont pas activés pour votre compte ou ont été refusés. Autorisez « paiements » puis réessayez.'), detail);
  }
}
