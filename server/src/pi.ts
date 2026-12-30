import type { Config } from './config.ts';
import { HttpError } from './http.ts';

export interface PiPayment {
  identifier: string; user_uid: string; amount: number; direction: string;
  metadata: Record<string, unknown>; from_address: string; to_address: string;
  status: { developer_approved: boolean; transaction_verified: boolean; developer_completed: boolean; cancelled: boolean; user_cancelled: boolean };
  transaction: null | { txid: string; verified: boolean };
}
export function piClient(config: Config) {
  async function call<T>(method: string, path: string, auth: string, body?: object): Promise<T> {
    const res = await fetch(`${config.PI_API_BASE}/v2${path}`, {
      method, headers: { authorization: auth, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      const code = ((await res.json().catch(() => ({}))) as any).error ?? '';
      console.warn(`API Pi ${method} ${path} ${res.status} ${code}`); // jamais de clé ni de jeton
      throw new HttpError(res.status === 401 && auth.startsWith('Bearer') ? 401 : 502, `Pi a refusé la demande (${res.status})`);
    }
    return res.json() as Promise<T>;
  }
  const key = `Key ${config.PI_API_KEY}`;
  const p = (pid: string) => `/payments/${encodeURIComponent(pid)}`;
  return {
    me: (accessToken: string) => call<{ uid: string; username: string }>('GET', '/me', `Bearer ${accessToken}`),
    get: (pid: string) => call<PiPayment>('GET', p(pid), key),
    approve: (pid: string) => call<PiPayment>('POST', `${p(pid)}/approve`, key),
    complete: (pid: string, txid: string) => call<PiPayment>('POST', `${p(pid)}/complete`, key, { txid }),
    /** Reversement de l'application vers un utilisateur (A2U). */
    create: (payment: { amount: number; memo: string; metadata: object; uid: string }) => call<PiPayment>('POST', '/payments', key, { payment }),
    incomplete: async () => (await call<{ incomplete_server_payments?: PiPayment[] }>('GET', '/payments/incomplete_server_payments', key)).incomplete_server_payments ?? [],
    cancel: (pid: string) => call<PiPayment>('POST', `${p(pid)}/cancel`, key),
    /** Vérifie sur la blockchain qu'un transfert natif précis a bien eu lieu. */
    async verifyTransfer(txid: string, from: string, to: string, value: string) {
      const get = async (path: string) => {
        const res = await fetch(`${config.PI_HORIZON_URL}${path}`, { signal: AbortSignal.timeout(20_000) });
        return res.ok ? (res.json() as Promise<any>) : null;
      };
      const tx = await get(`/transactions/${encodeURIComponent(txid)}`);
      if (!tx?.successful) return false;
      const ops = await get(`/transactions/${encodeURIComponent(txid)}/operations`);
      return !!ops?._embedded?.records?.some((o: any) => o.type === 'payment' && o.asset_type === 'native'
        && o.from === from && o.to === to && Math.abs(Number(o.amount) - Number(value)) < 5e-8);
    },
  };
}
export type Pi = ReturnType<typeof piClient>;
