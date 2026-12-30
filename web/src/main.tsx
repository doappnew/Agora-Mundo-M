import '@fontsource/poppins/latin-800.css';
import '@fontsource-variable/roboto';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { SessionProvider, useApi, useSession, api } from './api.tsx';
import { Logo } from './art.tsx';
import { Gate } from './gate.tsx';
import { Congrats } from './invite.tsx';
import { Search } from './search.tsx';
import { lang, setLang, t } from './i18n.ts';
import { Browse, Home, Markets, Product, Stores, Store, Messages, World } from './pages/market.tsx';
import { Account, Cart, Favorites, Legal, Orders } from './pages/customer.tsx';
import { Become, Merchant } from './pages/merchant.tsx';
import { Assistance, AssistanceCase, Chat, MerchantChat } from './pages/chat.tsx';
import { Admin } from './pages/admin.tsx';

/** Petit arc doré centré entre les deux mots du nom, choisi par le fondateur. */
const Ribbon = () => (
  <svg viewBox="4 4 124 17" className="pointer-events-none absolute left-1/2 top-[calc(100%+1px)] h-[6px] w-[44px] -translate-x-1/2" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="bande-or" x1="0" x2="1"><stop offset="0" stopColor="#a86c06" /><stop offset=".28" stopColor="#f6c94f" /><stop offset=".5" stopColor="#c8890f" /><stop offset=".72" stopColor="#ffdc7a" /><stop offset="1" stopColor="#a86c06" /></linearGradient></defs>
    <path d="M4 20C14 0 118 0 128 20C112 7 20 7 4 20Z" fill="url(#bande-or)" />
  </svg>
);

function Menu() {
  const { me, logout } = useSession();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [pathname]);
  const staff = me?.roles.some(r => r !== 'merchant');
  const item = 'flex items-center gap-3 px-4 py-3 text-sm font-bold hover:bg-cream';
  return (
    <div className="relative">
      <button className="grid size-10 place-items-center rounded-full text-2xl leading-none hover:bg-sand" aria-label={t('Menu')} aria-expanded={open} onClick={() => setOpen(!open)}>⋮</button>
      {open && <>
        <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
        <nav className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl bg-white text-ink shadow-2xl ring-1 ring-sand">
          <p className="border-b border-sand bg-cream px-4 py-3 text-sm font-bold">@{me?.username}</p>
          {me?.subscription ? <Link className={`${item} text-coral`} to="/merchant">🏪 {t('Ma boutique')}</Link>
            : <Link className={`${item} text-coral`} to="/become-merchant">🏪 {t('Devenir marchand')}</Link>}
          <Link className={item} to="/account">👤 {t('Mon compte')}{!!me?.unread && <span className="chip bg-coral text-white">{me.unread}</span>}</Link>
          <Link className={item} to="/orders">📦 {t('Mes commandes')}</Link>
          <Link className={item} to="/favorites">♡ {t('Favoris')}</Link>
          <Link className={item} to="/stores">🛍️ {t('Boutiques')}</Link>
          {staff && <Link className={item} to="/admin">⚙️ Admin</Link>}
          <button className={`${item} w-full`} onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}>🌍 {lang === 'fr' ? 'English' : 'Français'}</button>
          <Link className={item} to="/legal/privacy">🔒 {t('Confidentialité')}</Link>
          <button className={`${item} w-full border-t border-sand`} onClick={logout}>↩ {t('Se déconnecter')}</button>
        </nav>
      </>}
    </div>
  );
}

const Soon = ({ title }: { title: string }) => <div className="py-20 text-center"><h1 className="text-xl">{t(title)}</h1><p className="mt-3 inline-block rounded-full bg-white px-5 py-2 text-base font-bold text-leaf">{t('À venir')}</p></div>;

let sentToStore = false;
function Layout() {
  const { pathname } = useLocation();
  const nav = useNavigate();
  useEffect(() => { scrollTo(0, 0); }, [pathname]);
  const detail = ['/product/', '/chat/', '/store/'].some(p => pathname.startsWith(p));
  const bare = pathname.startsWith('/product/') || pathname.startsWith('/chat/');
  // Présence en ligne et pastille des messages non lus.
  const { me } = useSession();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!sentToStore && me?.subscription && !me.store && ['/', '/merchant', '/merchant/join'].includes(pathname)) { sentToStore = true; nav('/merchant/store', { replace: true }); }
  }, [me, pathname]);
  useEffect(() => {
    if (!me) return setUnread(0);
    const ping = () => { if (!document.hidden) api<{ unread: number }>('/ping', 'POST').then(r => setUnread(r.unread), () => {}); };
    ping();
    const timer = setInterval(ping, 20_000);
    return () => clearInterval(timer);
  }, [me?.username, pathname]);
  const categories = useApi<any[]>('/categories').data?.filter(c => !c.parent_id) ?? [];
  const links = [['/', 'Accueil', 'M3 11 12 3l9 8v10h-6v-6H9v6H3z'], ['/markets', 'Catégories', 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'], ['/messages', 'Messages', 'M4 4h16v13H9l-5 4zM8 9h8M8 13h5'],
    ['/cart', 'Panier', 'M3 4h3l2 11h10l2-8H7M9 20h.01M18 20h.01'], ['/account', 'Mon compte', 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM6 18c1.500-4 10.500-4 12 0']];
  if (pathname === '/makers' || pathname === '/advice') links[1] = ['/advice', 'Conseils', 'M2 12c2.500-4.500 6-7 10-7s7.500 2.500 10 7c-2.500 4.500-6 7-10 7s-7.500-2.500-10-7zM10 9l5 3-5 3z'];
  const tabbed = pathname === '/' || ['/markets', '/market/', '/search', '/stores', '/world', '/makers', '/advice'].some(p => pathname.startsWith(p));
  const tab = ({ isActive }: { isActive: boolean }) => `flex items-center border-b-2 ${isActive ? 'border-ink text-lg font-bold' : 'border-transparent'}`;
  const subTab = ({ isActive }: { isActive: boolean }) => `relative flex items-center ${isActive ? 'font-bold after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-full after:bg-ink' : ''}`;
  return (
    <div className="min-h-screen pb-20 md:pb-0">
      <header className="sticky top-0 z-40 bg-white text-ink shadow-md shadow-[#ffe1ec]/40">
        <div className="group mx-auto flex h-[52px] max-w-7xl items-center gap-2 border-b border-sand bg-gradient-to-r from-[#fff6fa] via-[#fffbfd] to-[#f5fbff] pl-3 pr-1">
          {detail && <button className="max-w-10 shrink-0 pr-1 text-3xl leading-none transition-all duration-300 group-has-[input:focus]:max-w-0 group-has-[input:focus]:overflow-hidden group-has-[input:focus]:opacity-0" aria-label={t('Retour')} onClick={() => history.length > 1 ? nav(-1) : nav('/')}>‹</button>}
          <Link to="/" aria-label="Agora Mundo" className="relative flex max-w-48 shrink-0 items-center gap-1 whitespace-nowrap transition-all duration-300 group-has-[input:focus]:max-w-0 group-has-[input:focus]:overflow-hidden group-has-[input:focus]:opacity-0"><Logo className="size-7" /><span className={`wordmark ${detail ? 'text-[14px]' : 'text-[16px]'} ${detail && !pathname.startsWith('/product/') ? 'hidden md:inline' : ''}`}><span className="text-[#0b2a6f]">Agora</span><span className="relative"> {(!detail || pathname.startsWith('/product/')) && <Ribbon />}</span><span className="wordmark-rose">Mundo</span></span></Link>
          <div className="min-w-0 flex-1"><Search /></div>
          <Link to="/cart" className="hidden size-10 place-items-center rounded-full text-xl hover:bg-sand md:grid" aria-label={t('Panier')}>🛒</Link>
          <div className="max-w-12 shrink-0 transition-all duration-300 group-has-[input:focus]:max-w-0 group-has-[input:focus]:overflow-hidden group-has-[input:focus]:opacity-0"><Menu /></div>
        </div>
        {tabbed && <div className="mx-auto max-w-7xl">
          <nav className="no-scrollbar flex h-[50px] items-stretch gap-7 overflow-x-auto whitespace-nowrap border-b border-sand px-3 text-base">
            <NavLink to="/" end className={tab}>{t('Produits')}</NavLink>
            <NavLink to="/makers" className={tab}>{t('Fabricants')}</NavLink>
            <NavLink to="/world" className={tab}>{t('Mondial')}</NavLink>
            <NavLink to="/stores" className={tab}>{t('Boutiques')}</NavLink>
          </nav>
          <nav className="no-scrollbar flex h-[44px] items-stretch gap-6 overflow-x-auto whitespace-nowrap bg-cream px-3 text-[13px]">
            <NavLink to="/" end className={subTab}>{t('Tous')}</NavLink>
            {categories.map(c => <NavLink key={c.id} to={`/market/${c.slug}`} className={subTab}>{lang === 'fr' ? c.name_fr : c.name_en}</NavLink>)}
          </nav>
        </div>}
      </header>
      <Congrats />
      {me?.subscription && !me.store && pathname !== '/merchant/store' && <Link to="/merchant/store" className="block bg-coral px-4 py-2 text-center text-sm font-bold text-white">{t('Dernière étape : envoyez la demande de votre boutique →')}</Link>}
      <main className="mx-auto max-w-7xl px-3 py-3">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/markets" element={<Markets />} />
          <Route path="/market/:category" element={<Browse />} />
          <Route path="/search" element={<Browse />} />
          <Route path="/product/:id" element={<Product />} />
          <Route path="/stores" element={<Stores />} />
          <Route path="/makers" element={<Soon title="Fabricants" />} />
          <Route path="/advice" element={<Soon title="Conseils" />} />
          <Route path="/world" element={<World />} />
          <Route path="/store/:slug" element={<Store />} />
          <Route path="/chat/:slug" element={<Chat />} />
          <Route path="/assistance" element={<Assistance />} />
          <Route path="/assistance/:id" element={<AssistanceCase />} />
          <Route path="/chat/client/:id" element={<MerchantChat />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/favorites" element={<Favorites />} />
          <Route path="/account" element={<Account />} />
          <Route path="/become-merchant" element={<Become />} />
          <Route path="/merchant/*" element={<Merchant />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="/legal/:page" element={<Legal />} />
          <Route path="*" element={<p className="card">{t('Page introuvable')}</p>} />
        </Routes>
      </main>
      <footer className="mx-auto flex max-w-7xl flex-wrap gap-4 px-4 py-8 text-xs text-ink/60">
        <Link to="/become-merchant">{t('Devenir marchand')}</Link><Link to="/legal/terms">{t('Conditions d’utilisation')}</Link>
        <Link to="/legal/privacy">{t('Confidentialité')}</Link><Link to="/legal/merchants">{t('Conditions marchands')}</Link><Link to="/legal/refunds">{t('Livraison et remboursement')}</Link>
      </footer>
      {!bare && <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-sand bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {links.map(([to, label, icon]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `relative flex h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? 'font-bold text-promo' : 'text-ink'}`}>
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>{t(label)}
          {to === '/messages' && unread > 0 && <span className="absolute right-3 top-1 grid min-w-4 place-items-center rounded-full bg-promo px-1 text-[10px] font-bold text-white">{unread}</span>}</NavLink>)}
      </nav>}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><SessionProvider><Gate><Layout /></Gate></SessionProvider></BrowserRouter>);
