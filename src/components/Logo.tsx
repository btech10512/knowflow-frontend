export default function Logo({ size = 32 }: { size?: number }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#6366f1" />
            <stop offset="1" stopColor="#8b5cf6" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="8" fill="url(#lg)" />
        <path d="M9 22V10m0 6 7-6m-7 6 7 6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <circle cx="23" cy="10" r="2" fill="#fff" />
        <circle cx="23" cy="22" r="2" fill="#fff" />
      </svg>
      <span className="text-[17px] font-semibold tracking-tight text-slate-900">KnowFlow<span className="text-brand-600"> AI</span></span>
    </div>
  );
}
