/** Illustration du marché : arches et étals, dessinée pour Agora Mundo. */
export const Market = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 320 220" className={className} aria-hidden="true">
    <circle cx="230" cy="62" r="46" fill="#ffd84d" opacity=".9" />
    <g fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity=".9">
      <path d="M22 200V128a40 40 0 0 1 80 0v72M120 200V96a40 40 0 0 1 80 0v104M218 200V128a40 40 0 0 1 80 0v72" />
    </g>
    <g>
      <rect x="36" y="150" width="52" height="50" rx="8" fill="#ffb000" /><rect x="134" y="132" width="52" height="68" rx="8" fill="#ffffff" />
      <rect x="232" y="158" width="52" height="42" rx="8" fill="#ffd84d" /><circle cx="62" cy="134" r="14" fill="#ffffff" />
      <rect x="146" y="112" width="28" height="20" rx="6" fill="#ffb000" /><circle cx="248" cy="146" r="12" fill="#ffb000" /><circle cx="270" cy="148" r="10" fill="#ffffff" />
    </g>
    <path d="M6 204h308" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" />
  </svg>
);
export const Logo = ({ className = 'size-9' }: { className?: string }) => <img src="/icon-192.png" alt="" className={`${className} rounded-xl bg-white`} />;
