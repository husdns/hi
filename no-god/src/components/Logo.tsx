import { useId } from "react";

/** Custom mark: a broken halo cut by a blood-red slash — the eclipse of the divine. */
export function LogoMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} role="img" aria-label="NO GOD">
      <defs>
        <linearGradient id={`r${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e9d5ff" />
          <stop offset="0.55" stopColor="#a855f7" />
          <stop offset="1" stopColor="#5b21b6" />
        </linearGradient>
        <linearGradient id={`s${id}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#7f1d1d" />
          <stop offset="0.5" stopColor="#e11d48" />
          <stop offset="1" stopColor="#fda4af" />
        </linearGradient>
        <filter id={`g${id}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.6" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <g filter={`url(#g${id})`}>
        {/* broken halo: two arcs with a gap where the slash passes */}
        <path d="M 50.3 19.8 A 22 22 0 0 1 21.5 51.4" fill="none" stroke={`url(#r${id})`} strokeWidth="3.2" strokeLinecap="round" />
        <path d="M 13.7 44.2 A 22 22 0 0 1 35.2 10.2" fill="none" stroke={`url(#r${id})`} strokeWidth="3.2" strokeLinecap="round" opacity="0.55" />
        <circle cx="32" cy="32" r="5.2" fill="none" stroke="#f5f3f7" strokeWidth="1.4" opacity="0.85" />
        <path d="M 12 54 L 54 8" stroke={`url(#s${id})`} strokeWidth="3.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`latin inline-flex items-center gap-2.5 font-display font-bold tracking-[0.32em] ${className}`}>
      <LogoMark size={30} />
      <span>NO<span className="mx-[0.35em] inline-block h-[0.12em] w-[0.55em] bg-gradient-to-r from-blood to-violet-glow align-[0.3em]" />GOD</span>
    </span>
  );
}
