/** Faux serveur Pi et Horizon, UNIQUEMENT pour les tests et la démonstration locale.
 *  La configuration de production refuse toute adresse autre que celles de Pi. */
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';

export const APP_WALLET = 'G' + 'A'.repeat(55);
export async function fakePi(port = 0) {
  const payments = new Map<string, any>();
  const chain = new Map<string, any>();
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = raw && req.headers['content-type']?.includes('json') ? JSON.parse(raw) : {};
    const send = (code: number, data: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }); res.end(JSON.stringify(data)); };
    if (req.method === 'OPTIONS') return send(200, {});
    const url = req.url!;
    if (url === '/v2/me') {
      const name = /^Bearer test-token-(\w+)$/.exec(req.headers.authorization ?? '')?.[1];
      return name ? send(200, { uid: `uid-${name}`, username: name }) : send(401, { error: 'unauthorized' });
    }
    if (url === '/v2/payments' && req.method === 'POST') {
      const x = body.payment, identifier = randomBytes(12).toString('hex');
      const p = { identifier, user_uid: x.uid, amount: x.amount, metadata: x.metadata, direction: 'app_to_user', from_address: APP_WALLET, to_address: Keypair.random().publicKey(),
        transaction: null, status: { developer_approved: true, transaction_verified: false, developer_completed: false, cancelled: false, user_cancelled: false } };
      payments.set(identifier, p);
      return send(200, p);
    }
    if (url === '/v2/payments/incomplete_server_payments') return send(200, { incomplete_server_payments: [...payments.values()].filter(p => p.direction === 'app_to_user' && !p.status.developer_completed && !p.status.cancelled) });
    if (url.startsWith('/accounts/')) return send(200, { sequence: '100' });
    if (url === '/fee_stats') return send(200, { last_ledger_base_fee: '100000' });
    if (url === '/transactions' && req.method === 'POST') {
      const tx: any = TransactionBuilder.fromXDR(new URLSearchParams(raw).get('tx')!, 'Pi Testnet');
      const op = tx.operations[0], txid = Buffer.from(tx.hash()).toString('hex');
      chain.set(txid, { type: 'payment', asset_type: 'native', from: tx.source, to: op.destination, amount: op.amount });
      const p = payments.get(Buffer.from(tx.memo.value).toString());
      if (p) p.transaction = { txid, verified: true };
      return send(200, {});
    }
    const pay = /^\/v2\/payments\/([\w-]+)(?:\/(\w+))?$/.exec(url);
    if (pay) {
      const p = payments.get(pay[1]);
      if (!p || req.headers.authorization !== 'Key test-key') return send(404, { error: 'payment_not_found' });
      if (pay[2] === 'approve') p.status.developer_approved = true;
      if (pay[2] === 'cancel') p.status.cancelled = true;
      if (pay[2] === 'complete') {
        if (p.transaction?.txid !== body.txid) return send(400, { error: 'invalid_txid' });
        p.status.developer_completed = true;
      }
      return send(200, p);
    }
    const tx = /^\/transactions\/(\w+)(\/operations)?$/.exec(url);
    if (tx) {
      const t = chain.get(tx[1]);
      return t ? send(200, tx[2] ? { _embedded: { records: [t] } } : { successful: true }) : send(404, {});
    }
    send(404, {});
  });
  await new Promise<void>(r => server.listen(port, r));
  const transfer = (from: string, to: string, amount: number) => {
    const txid = randomBytes(32).toString('hex');
    chain.set(txid, { type: 'payment', asset_type: 'native', from, to, amount: amount.toFixed(7) });
    return txid;
  };
  return {
    url: `http://localhost:${(server.address() as any).port}`,
    transfer,
    /** Transferts enregistrés sur la fausse blockchain. */
    transfers: () => [...chain.values()],
    /** Ce que ferait le SDK : créer le paiement chez Pi. */
    create(username: string, amount: number, metadata: object) {
      const identifier = randomBytes(12).toString('hex');
      payments.set(identifier, { identifier, user_uid: `uid-${username}`, amount, metadata, direction: 'user_to_app',
        from_address: 'G' + 'B'.repeat(55), to_address: APP_WALLET, transaction: null,
        status: { developer_approved: false, transaction_verified: false, developer_completed: false, cancelled: false, user_cancelled: false } });
      return identifier;
    },
    /** Ce que ferait le portefeuille : signer et diffuser la transaction. */
    sign(identifier: string) {
      const p = payments.get(identifier);
      const txid = transfer(p.from_address, p.to_address, p.amount);
      p.transaction = { txid, verified: true }; p.status.transaction_verified = true;
      return txid;
    },
    close: () => new Promise(r => server.close(r)),
  };
}
