import { Conversations } from '../inbox.tsx';
import { Dispute } from '../dispute.tsx';
import { useState, type ReactNode } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { api, useApi, useSession } from '../api.tsx';
import { date, pi, status, t } from '../i18n.ts';
import { Empty, Guard, State, useAction } from '../ui.tsx';
import { Stat } from './merchant.tsx';

/** Liste administrative : charge, affiche, et recharge après action. */
function List({ path, row, search }: { path: string; row: (x: any, act: (p: string, method: string, body?: object) => void) => ReactNode; search?: boolean }) {
  const [q, setQ] = useState('');
  const { data, error, reload } = useApi<any[]>(search ? `${path}?q=${encodeURIComponent(q)}` : path);
  const { run } = useAction();
  const act = (p: string, method: string, body?: object) => { run(() => api(p, method, body), t('Enregistré')).then(reload); };
  return <div className="space-y-2">{search && <input className="field" placeholder={t('Rechercher')} value={q} onChange={e => setQ(e.target.value)} />}
    <State data={data} error={error}>{() => data!.length ? <>{data!.map((x, i) => <div key={x.id ?? i} className="card flex flex-wrap items-center gap-2 !p-3 text-sm">{row(x, act)}</div>)}</> : <Empty>{t('Rien à afficher.')}</Empty>}</State></div>;
}
const Btn = ({ onClick, children }: { onClick: () => void; children: string }) => <button className="btn-soft !px-3 !py-1" onClick={onClick}>{t(children)}</button>;
const Grow = ({ children }: { children: ReactNode }) => <div className="min-w-0 flex-1">{children}</div>;

const LABELS: Record<string, string> = { price: 'Prix (Pi)', name_fr: 'Nom (français)', name_en: 'Nom (anglais)', slug: 'Identifiant', description: 'Description', icon: 'Icône', parent_id: 'Catégorie parente (numéro, 0 = aucune)', position: 'Ordre', active: 'Active', code: 'Code', name: 'Nom', price_monthly: 'Prix mensuel (Pi)', price_yearly: 'Prix annuel (Pi)', max_products: 'Limite de produits', features: 'Avantages', promotions: 'Promotions', rank: 'Ordre', rate: 'Taux (%)', categoryId: 'Numéro de catégorie', storeId: 'Numéro de boutique' };

/** Petit formulaire générique piloté par ses valeurs initiales. */
function Editor({ initial, save, label }: { initial: Record<string, any>; save: (v: any) => Promise<unknown>; label: string }) {
  const [v, set] = useState(initial);
  const { run, busy } = useAction();
  return <form className="card grid grid-cols-2 gap-2 md:grid-cols-4" onSubmit={e => { e.preventDefault(); run(() => save(v), t('Enregistré')); }}>
    {Object.entries(initial).map(([k, init]) => <label key={k} className="text-xs font-bold">{t(LABELS[k] ?? k)}{typeof init === 'boolean'
      ? <input type="checkbox" className="ml-2" checked={v[k]} onChange={e => set({ ...v, [k]: e.target.checked })} />
      : <input className="field mt-1" type={typeof init === 'number' ? 'number' : 'text'} step="any" value={v[k] ?? ''} onChange={e => set({ ...v, [k]: typeof init === 'number' ? Number(e.target.value) : e.target.value })} />}</label>)}
    <button className="btn col-span-2 md:col-span-4" disabled={busy}>{t(label)}</button></form>;
}

function Dashboard() {
  const { data, error } = useApi<any>('/admin/dashboard');
  const L: [string, string, boolean?][] = [['users', 'Utilisateurs'], ['customers', 'Clients'], ['merchants', 'Marchands'], ['active_stores', 'Boutiques actives'], ['suspended_stores', 'Boutiques suspendues'], ['pending_stores', 'Boutiques à valider'], ['new_stores', 'Nouvelles boutiques (30 j)'], ['products', 'Produits'], ['orders', 'Commandes payées'], ['volume', 'Volume des ventes', true], ['commissions', 'Commissions', true], ['subscriptions', 'Inscriptions encaissées', true], ['due_pending', 'Dû en attente', true], ['due_available', 'Dû disponible', true], ['paid_out', 'Reversements réalisés', true], ['pending_payments', 'Paiements en attente'], ['failed_payments', 'Paiements annulés'], ['review_payments', 'Paiements à examiner']];
  return <State data={data} error={error}>{() => <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{L.map(([k, l, money]) => <Stat key={k} label={l} value={money ? pi(data[k]) : data[k]} />)}</div>}</State>;
}
const DOCS = [['pi_menu', 'Menu Pi Network'], ['pi_kyc', 'KYC Pi']] as const;
function IdentityFile({ userId, kind, label }: { userId: number; kind: string; label: string }) {
  const [image, setImage] = useState('');
  const { run, busy } = useAction();
  return <div className="w-full"><button className="btn-soft !px-3 !py-1" disabled={busy} onClick={() => image ? setImage('') : run(async () => setImage((await api(`/admin/identity/${userId}/${kind}`)).image))}>🔎 {t(label)}</button>
    {image && <img src={image} alt={t(label)} className="mt-2 w-full rounded-xl" />}</div>;
}
const StoreList = () => <List search path="/admin/stores" row={(s, act) => {
  const review = (verification: string, note?: string) => act(`/admin/stores/${s.id}`, 'POST', { verification, note });
  const state = s.verification === 'verified' ? 'Validée' : s.review_note ? 'Refusée' : 'En attente de validation';
  return <><div className="flex w-full items-center gap-3">{s.logo_url && <img src={s.logo_url} alt="" className="size-12 rounded-lg object-cover" />}
    <Grow><strong>{s.name}</strong> · @{s.owner}<br /><span className="chip">{t(state)}</span> {s.status !== 'active' && <span className="chip">{t('Suspendue')}</span>} <span className="text-ink/60">{s.products} {t('Produits')}</span></Grow></div>
    <dl className="grid w-full grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[13px]">{[['Pays', s.country], ['Ville', s.city], ['Adresse', s.address], ['Contact', s.contact], ['Description', s.description], ['À propos', s.about],
      ['Zones de livraison', s.delivery_zones.map((z: any) => `${[z.city, z.country].filter(Boolean).join(', ')} : ${z.fee} Pi`).join(' ; ')], ['Portefeuille', s.wallet_address], ['Motif du refus', s.review_note]]
      .filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-ink/60">{t(k)}</dt><dd className="break-all">{v}</dd></div>)}</dl>
    <div className="w-full space-y-1 rounded-lg bg-cream p-2 text-[13px]"><strong>🛡 {t('Nom')} : {s.full_name ?? '—'}</strong>
      <p>{t('Pseudo Pi écrit par le vendeur')} : <strong>@{s.pi_username || '—'}</strong><br />{t('Pseudo Pi du compte connecté')} : <strong>@{s.owner}</strong></p>
      {s.pi_username && (s.pi_username.toLowerCase() === s.owner.toLowerCase() ? <p className="font-bold text-leaf">✓ {t('Les deux pseudos sont identiques')}</p> : <p className="font-bold text-coral">⚠ {t('Les deux pseudos sont différents : ne validez pas sans explication')}</p>)}
      <p>{t('Vérifiez que les captures montrent ce même pseudo, et « KYC : Vérifié ».')}</p>
      {DOCS.map(([k, label]) => s.identity.includes(k) ? <IdentityFile key={k} userId={s.owner_id} kind={k} label={label} /> : <p key={k} className="text-coral">✗ {t(label)} : {t('manquant')}</p>)}</div>
    <p className="w-full rounded-lg bg-cream p-2 text-[13px]">{t('Suivi')} : {s.delivered} {t('livrées')} · {s.disputes} {t('litiges')} · {s.late} {t('retards')} · {s.refunds} {t('remboursées')} · ★ {s.rating ?? '—'}<br />{s.charter_accepted_at ? `✓ ${t('Charte acceptée le')} ${date(s.charter_accepted_at)}` : t('Charte non acceptée')}</p>
    {s.disputes >= 3 && <p className="w-full font-bold text-coral">⚠ {t('À examiner : 3 litiges ou plus')}</p>}
    {s.verification !== 'verified' && <><button className="btn !py-1.5" onClick={() => review('verified')}>{t('Valider la boutique')}</button>
      <Btn onClick={() => { const note = prompt(t('Motif du refus')); if (note) review('unverified', note); }}>{t('Refuser')}</Btn></>}
    {s.verification === 'verified' && <Btn onClick={() => review('unverified')}>{t('Retirer la validation')}</Btn>}
    <Btn onClick={() => act(`/admin/stores/${s.id}`, 'POST', { status: s.status === 'active' ? 'suspended' : 'active' })}>{s.status === 'active' ? 'Suspendre' : 'Réactiver'}</Btn></>; }} />;
const Products = () => <List search path="/admin/products" row={(p, act) => <><Grow>{p.title} · {p.store} <span className="chip">{status(p.status)}</span></Grow><Btn onClick={() => act(`/admin/products/${p.id}`, 'POST', { blocked: p.status !== 'blocked' })}>{p.status === 'blocked' ? 'Débloquer' : 'Bloquer'}</Btn></>} />;

function Incomplete() {
  const { data, reload } = useApi<any[]>('/admin/stores-incomplete');
  const { busy, run } = useAction();
  const { toast } = useSession();
  if (!data?.length) return null;
  const message = `${t('Bonjour ! Votre inscription vendeur sur Agora Mundo est payée. Dernière étape : envoyez la demande de votre boutique ici (vous ne repayez pas) :')} pi://${location.host}/merchant/store`;
  const copy = () => navigator.clipboard?.writeText(message).then(() => toast(t('Message copié.')), () => toast(message)) ?? toast(message);
  return <div className="card mb-3 space-y-2 text-sm"><h3 className="font-bold">{t('Inscrits sans demande de boutique')} ({data.length})</h3>
    <p className="text-xs text-ink/60">{t('Ils doivent ouvrir « Ma boutique », remplir le formulaire et l’envoyer.')}</p>
    {data.map(u => <div key={u.id} className="flex items-center justify-between gap-2"><span>@{u.username}{u.reminded_at && <span className="block text-xs text-ink/50">{t('Rappelé le')} {date(u.reminded_at)}</span>}</span>
      <button className="btn-soft !py-1" disabled={busy} onClick={async () => { if (await run(() => api(`/admin/stores-incomplete/${u.id}/remind`, 'POST'), t('Rappel envoyé'))) reload(); }}>{t('Rappeler')}</button></div>)}
    <button className="btn w-full" onClick={copy}>{t('Copier le message pour WhatsApp')}</button></div>;
}
const Stores = () => <><Incomplete /><StoreList /></>;

function Categories() {
  const [edit, setEdit] = useState<any>(null);
  const [n, setN] = useState(0);
  const blank = { name_fr: '', name_en: '', slug: '', description: '', icon: '🛍️', parent_id: 0, position: 100, active: true };
  const value = edit ? Object.fromEntries(Object.keys(blank).map(k => [k, edit[k] ?? 0])) : blank;
  return <div className="space-y-3">
    <Editor key={`${edit?.id}-${n}`} initial={value} label={edit ? 'Modifier la catégorie' : 'Créer la catégorie'} save={async v => { await api(edit ? `/admin/categories/${edit.id}` : '/admin/categories', edit ? 'PUT' : 'POST', { ...v, parent_id: v.parent_id || null }); setEdit(null); setN(x => x + 1); }} />
    <List key={n} path="/admin/categories" row={(c, act) => <><Grow>{c.icon} {c.name_fr} <span className="text-ink/50">#{c.id} · {c.slug}{c.parent_id && ` · ↳ ${c.parent_id}`}{!c.active && ' · off'}</span></Grow><Btn onClick={() => setEdit(c)}>{t('Modifier')}</Btn><Btn onClick={() => confirm(t('Supprimer ?')) && act(`/admin/categories/${c.id}`, 'DELETE')}>{t('Supprimer')}</Btn></>} />
  </div>;
}
function Plans() {
  const [n, setN] = useState(0);
  const { data } = useApi<any[]>(`/admin/plans?v=${n}`);
  const plan = data?.find(p => p.code === 'lifetime');
  return <div className="space-y-3">
    <p className="text-xs text-ink/60">{t('Prix unique payé par chaque nouveau marchand, valable à vie.')}</p>
    {plan && <Editor key={n} initial={{ price: Number(plan.price_monthly), active: plan.active }} label="Enregistrer" save={async v => { await api(`/admin/plans/${plan.id}`, 'PUT', { code: plan.code, name: plan.name, price_monthly: v.price, price_yearly: v.price, max_products: null, features: plan.features, promotions: true, rank: plan.rank, active: v.active }); setN(x => x + 1); }} />}
    <h3 className="text-lg">{t('Marchands inscrits')}</h3>
    <List path="/admin/subscriptions" row={(s, act) => <><Grow>@{s.username} · {date(s.starts_at)}{s.suspended && <span className="chip">{t('Suspendu')}</span>}</Grow><Btn onClick={() => act(`/admin/subscriptions/${s.id}`, 'POST', { suspended: !s.suspended })}>{s.suspended ? 'Réactiver' : 'Suspendre'}</Btn></>} />
  </div>;
}
function Commissions() {
  const [n, setN] = useState(0);
  const { data } = useApi<any[]>('/admin/commissions');
  return <div className="space-y-3">
    <p className="text-xs text-ink/60">{t('Laissez 0 pour le taux général. Sinon indiquez l’identifiant d’une catégorie ou d’une boutique.')}</p>
    <Editor initial={{ rate: 5, categoryId: 0, storeId: 0 }} label="Enregistrer le taux" save={async v => { await api('/admin/commission-rules', 'PUT', { rate: v.rate, categoryId: v.categoryId || null, storeId: v.storeId || null }); setN(x => x + 1); }} />
    <List key={n} path="/admin/commission-rules" row={r => <Grow>{Number(r.rate)} % — {r.category ?? r.store ?? t('Taux général')}</Grow>} />
    <h3 className="text-lg">{t('Commissions par boutique et catégorie')}</h3>
    {data?.map((r, i) => <p key={i} className="card !p-3 text-sm">{r.store} · {r.category} · {t('Ventes')} {pi(r.sales)} · {pi(r.commission)}</p>)}
    <button className="btn-soft" onClick={async () => {
      const res = await fetch('/api/admin/commissions?format=csv', { headers: { authorization: `Bearer ${localStorage.getItem('token')}` } });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await res.blob()), download: 'commissions.csv' }); a.click(); URL.revokeObjectURL(a.href);
    }}>{t('Exporter en CSV')}</button>
  </div>;
}
function Payouts() {
  const { data, error, reload } = useApi<any>('/admin/payouts');
  const { run } = useAction();
  return <State data={data} error={error}>{() => <div className="space-y-3">
    <p className="card text-sm">{t('1. Payez le marchand depuis le portefeuille de l’application. 2. Collez le TXID : il est vérifié sur la blockchain avant d’être enregistré.')}<br /><span className="break-all text-ink/60">{data.appWallet || t('APP_WALLET_ADDRESS non configurée')}</span></p>
    {data.due.map((s: any) => <form key={s.id} className="card space-y-2 text-sm" onSubmit={e => { e.preventDefault(); const txid = String(new FormData(e.currentTarget).get('txid')).trim(); run(() => api('/admin/payouts', 'POST', { storeId: s.id, amount: Number(s.available), txid }), t('Reversement enregistré')).then(reload); }}>
      <p><strong>{s.name}</strong> · {pi(s.available)}</p><p className="break-all">{s.wallet_address ?? t('Portefeuille non renseigné')}</p><div className="flex gap-2"><input name="txid" required className="field" placeholder="TXID" /><button className="btn">{t('Vérifier')}</button></div></form>)}
    {!data.due.length && <Empty>{t('Aucune somme à reverser.')}</Empty>}
    {data.history.map((p: any) => <p key={p.id} className="break-all text-xs">{date(p.created_at)} · {p.store} · {pi(p.amount)} · {p.txid}</p>)}
  </div>}</State>;
}
const Receipts = () => <><p className="card mb-3 text-sm">{t('Colis envoyés dont le client n’a pas encore signé l’accusé. L’argent reste bloqué. Le client est relancé tous les 3 jours.')}</p>
  <List path="/admin/receipts" row={(o, act) => <><Grow><strong>{o.store}</strong> → @{o.buyer} · {pi(o.total)}<br />{status(o.status)} · {date(o.status_at)}{o.tracking && ` · ${t('Suivi')} : ${o.tracking}`}{o.phone && <><br />☎ {o.phone}</>}</Grow>
    {o.shipping_proof && <a className="text-xs underline" href={o.shipping_proof} target="_blank" rel="noreferrer">{t('Photo de l’envoi')}</a>}
    {o.late ? <Btn onClick={() => confirm(t('Ouvrir un dossier ? Le client et le vendeur pourront s’expliquer, puis vous déciderez.')) && act(`/admin/receipts/${o.id}/open`, 'POST', {})}>{t('Ouvrir un dossier')}</Btn> : <span className="chip">{t('Dans les délais')}</span>}</>} /></>;
const Reports = () => <List path="/admin/reports" row={(r, act) => {
  const close = (outcome: string) => { const note = prompt(t('Note de décision')); if (!note) return; const txid = outcome === 'refunded' ? prompt(t('TXID du remboursement déjà effectué')) : undefined; if (txid !== null) act(`/admin/reports/${r.id}`, 'POST', { outcome, note, txid: txid?.trim() }); };
  return <>{r.kind === 'dispute' && <Dispute subId={r.sub_order_id} />}<Grow><span className="chip">{r.kind === 'dispute' ? t('Litige') : r.kind === 'buyer' ? t('Acheteur signalé') : t('Signalement')}</span> {r.kind === 'buyer' ? `@${r.buyer} (${t('par')} ${r.store_name})` : `@${r.username}`} · {r.product ?? (r.total && pi(r.total))}{r.kind === 'dispute' && ` · ${r.store_name}`} <p>{r.reason}</p>{r.resolution && <em>{r.resolution}</em>}</Grow>
    {r.status === 'open' ? (r.kind === 'dispute' ? <><Btn onClick={() => close('delivered')}>{t('Livrée')}</Btn><Btn onClick={() => close('refunded')}>{t('Remboursée')}</Btn></> : <><Btn onClick={() => close('resolved')}>{t('Traité')}</Btn><Btn onClick={() => close('rejected')}>{t('Rejeter')}</Btn></>) : <span className="chip">{t(r.status === 'resolved' ? 'Traité' : 'Rejeté')}</span>}</>;
}} />;
const Users = () => <List search path="/admin/users" row={(u, act) => <><Grow>@{u.username} #{u.id} {u.roles.map((r: string) => <span key={r} className="chip">{r}</span>)} {u.blocked && <span className="chip bg-coral text-white">{t('Bloqué')}</span>}</Grow>
  <Btn onClick={() => act(`/admin/users/${u.id}`, 'POST', { blocked: !u.blocked })}>{u.blocked ? 'Débloquer' : 'Bloquer'}</Btn>
  {['moderator', 'finance'].map(role => <button key={role} className="chip" onClick={() => act(`/admin/users/${u.id}`, 'POST', { role, grant: !u.roles.includes(role) })}>{u.roles.includes(role) ? '−' : '+'} {role}</button>)}</>} />;
const Payments = () => <List path="/admin/payments" row={p => <><Grow>@{p.username} · {p.purpose} · {date(p.created_at)}<p className="break-all text-xs text-ink/50">{p.txid}</p></Grow><strong>{pi(p.amount)}</strong><span className="chip">{status(p.status)}</span></>} />;
const Audit = () => <List path="/admin/audit" row={a => <Grow>{new Date(a.at).toLocaleString()} · @{a.actor ?? 'système'} · <strong>{a.action}</strong> · {a.target}</Grow>} />;

function SupportInbox() {
  return <Conversations path="/admin/support" to={m => `/assistance/${m.customer_id}`} empty={t('Aucun message pour le moment.')} />;
}

export function Admin() {
  const tabs: [string, string, () => ReactNode][] = [['', 'Vue générale', Dashboard], ['stores', 'Boutiques', Stores], ['products', 'Produits', Products], ['categories', 'Catégories', Categories], ['plans', 'Inscription', Plans], ['commissions', 'Commissions', Commissions], ['payouts', 'Reversements', Payouts], ['receipts', 'Accusés', Receipts], ['reports', 'Litiges', Reports], ['users', 'Utilisateurs', Users], ['support', 'Assistance', SupportInbox], ['payments', 'Paiements', Payments], ['audit', 'Journal', Audit]];
  const Inner = () => {
    const { me } = useSession();
    if (!me!.roles.some(r => r !== 'merchant')) return <p className="card">{t('Accès réservé à l’administration.')}</p>;
    return <div className="space-y-4"><h1 className="text-3xl">{t('Administration')}</h1>
      <nav className="flex gap-2 overflow-x-auto">{tabs.map(([to, l]) => <NavLink key={to} end to={`/admin/${to}`} className={({ isActive }) => `${isActive ? 'btn' : 'btn-soft'} shrink-0 !py-1.5`}>{t(l)}</NavLink>)}</nav>
      <Routes>{tabs.map(([to, , C]) => <Route key={to} path={to} element={<C />} />)}</Routes></div>;
  };
  return <Guard><Inner /></Guard>;
}
