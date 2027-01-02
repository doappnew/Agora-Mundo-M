import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { lang, t } from './i18n.ts';
import { initPi, piAuthenticate, piAuthorisePayments, PiError, waitForPi } from './pi.ts';

/** Doit correspondre à la version attendue par le serveur. */
export const PRIVACY_VERSION = 2;
/** À tenir égale à celle du serveur (rules.ts). */
export const CHARTER_VERSION = 2;
let token = (() => { try { return localStorage.getItem('token'); } catch { return null; } })();
const keep = (v: string | null) => { token = v; try { v ? localStorage.setItem('token', v) : localStorage.removeItem('token'); } catch { /* session en mémoire */ } };

export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, { method, headers: { 'x-lang': lang, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { if (res.status === 401) keep(null); throw new Error(data.error ?? t('Une erreur est survenue')); }
  return data;
}

export function useApi<T = any>(path: string | null) {
  const [state, set] = useState<{ data?: T; error?: string; path?: string | null }>({});
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    api<T>(path).then(data => live && set({ data, path }), e => live && set({ error: e.message, path }));
    return () => { live = false; };
  }, [path, n]);
  const fresh = state.path === path ? state : {};
  return { data: fresh.data, error: fresh.error, reload: () => setN(x => x + 1) };
}

interface Me { username: string; roles: string[]; unread: number; store: null | { slug: string; name: string; verification: string }; subscription: null | { code: string; plan_name: string; ends_at: string; promotions: boolean } }
interface Session { me: Me | null; ready: boolean; login: () => Promise<boolean>; logout: () => void; refresh: () => Promise<void>; toast: (m: string) => void; pay: (i: Intent) => Promise<string> }
export interface Intent { ref: number; amount: number; memo: string }
const Ctx = createContext<Session>(null!);
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(!token);
  const toast = useCallback((m: string, ms = 4500) => { setMessage(m); setTimeout(() => setMessage(''), ms); }, []);
  const refresh = useCallback(async () => { if (token) await api<Me>('/me').then(setMe, () => setMe(null)); setReady(true); }, []);
  useEffect(() => { waitForPi().then(ok => ok && initPi()); refresh(); }, [refresh]);

  // Trace du point d'échec (aucun jeton ni identité), pour le diagnostic.
  const trace = (stage: string, detail: string) => { fetch(`/api/client-error?${new URLSearchParams({ stage, message: detail, host: location.host })}`).catch(() => {}); };
  const resumePayments = async (pending: any[]) => {
    for (const p of pending) await api('/payments/resolve', 'POST', { paymentId: p.identifier }).catch(e => toast(e.message));
  };

  const login = async () => {
    let stage = 'pi';
    try {
      const pending: any[] = [];
      const auth: any = await piAuthenticate((p: any) => pending.push(p));
      stage = 'serveur';
      keep((await api<{ token: string }>('/auth/pi', 'POST', { accessToken: auth.accessToken, privacyVersion: PRIVACY_VERSION })).token);
      await resumePayments(pending);
      await refresh();
      return true;
    } catch (e: any) {
      const message = String(e?.message ?? e ?? t('Connexion impossible'));
      trace(stage, e instanceof PiError ? e.detail : message.slice(0, 120));
      // Assez long pour être lu ou capturé.
      toast(stage === 'pi' ? message : `${message} (${t('serveur')})`, 15_000);
      return false;
    }
  };

  /** Le navigateur transmet les étapes ; seul le serveur décide que c'est payé. */
  const pay = async ({ ref, amount, memo }: Intent) => {
    // Une session reprise n'a pas forcément l'autorisation de paiement côté SDK.
    if (!window.Pi || !(await login())) throw new Error(t('Le paiement nécessite Pi Browser.'));
    const pending: any[] = [];
    try { await piAuthorisePayments((p: any) => pending.push(p)); }
    catch (e: any) { trace('paiement', e.detail ?? ''); throw e; }
    await resumePayments(pending);
    return new Promise<string>((resolve, reject) => {
      let piId = '';
      window.Pi.createPayment({ amount, memo, metadata: { ref } }, {
        onReadyForServerApproval: (id: string) => { piId = id; api('/payments/approve', 'POST', { paymentId: id }).catch(reject); },
        onReadyForServerCompletion: (id: string, txid: string) => api('/payments/complete', 'POST', { paymentId: id, txid }).then(r => resolve(r.status), reject),
        onCancel: (id: string) => api('/payments/resolve', 'POST', { paymentId: id }).then(r => resolve(r.status), reject),
        onError: (e: Error) => { if (!piId) api('/payments/abandon', 'POST', { ref }).catch(() => {}); reject(e); },
      });
    });
  };

  return (
    <Ctx.Provider value={{ me, ready, login, logout: () => { keep(null); setMe(null); }, refresh, toast, pay }}>
      {children}
      {message && <div role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md rounded-2xl bg-ink px-4 py-3 text-sm text-cream shadow-xl">{message}</div>}
    </Ctx.Provider>
  );
}
