import { useState } from 'react';
import { motion } from 'motion/react';
import { nf } from '../lib/format';

/** Single-series vertical bars with a hover/tap tooltip. Bars are RTL-ordered (first item on the right). */
export function BarChart({ data, height = 200, unit = '' }: { data: { label: string; sub?: string; value: number }[]; height?: number; unit?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const nice = niceMax(max);
  const ticks = [0, nice / 2, nice];
  return (
    <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
      <div className="absolute inset-0 bottom-7 flex flex-col justify-between pointer-events-none">
        {[...ticks].reverse().map((t, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="text-[10.5px] text-muted w-10 text-left num">{short(t)}</span>
            <div className="grow border-t border-dashed border-line" />
          </div>
        ))}
      </div>
      <div className="absolute inset-0 bottom-7 right-0 left-12 flex items-end gap-[6px]">
        {data.map((d, i) => {
          const h = (d.value / nice) * 100;
          return (
            <div key={i} className="relative flex-1 h-full flex items-end justify-center cursor-pointer"
              onMouseEnter={() => setHover(i)} onClick={() => setHover(hover === i ? null : i)}>
              <motion.div className={`w-full max-w-9 rounded-t-[4px] ${d.value > 0 ? 'gold-bg' : 'bg-surface-3'} ${hover != null && hover !== i ? 'opacity-45' : ''} transition-opacity`}
                initial={{ height: 0 }} animate={{ height: `${Math.max(d.value > 0 ? 2 : 1, h)}%` }} transition={{ duration: .7, delay: i * .04, ease: [.2, .7, .2, 1] }} />
              {hover === i && (
                <div className="absolute z-10 bottom-[calc(100%+8px)] -translate-y-0 whitespace-nowrap glass border border-line rounded-xl px-3 py-2 shadow-[var(--shadow-lg)] text-center"
                  style={{ bottom: `calc(${Math.max(2, h)}% + 10px)` }}>
                  <p className="text-[11px] text-muted">{d.sub ?? d.label}</p>
                  <p className="font-bold text-sm num">{nf(d.value)} {unit}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="absolute bottom-0 right-0 left-12 h-6 flex gap-[6px]">
        {data.map((d, i) => <span key={i} className={`flex-1 text-center text-[11px] truncate ${hover === i ? 'text-ink font-semibold' : 'text-muted'}`}>{d.label}</span>)}
      </div>
    </div>
  );
}

/** Two-part ring (collected vs remaining) with centered headline. */
export function Ring({ value, total, size = 168, label }: { value: number; total: number; size?: number; label: string }) {
  const pct = total > 0 ? Math.min(1, value / total) : 0;
  const r = 42, c = 2 * Math.PI * r;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="-rotate-90 absolute inset-0" aria-hidden>
        <defs>
          <linearGradient id="ringGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6e3a1" /><stop offset=".5" stopColor="#d9ae52" /><stop offset="1" stopColor="#a87b22" /></linearGradient>
        </defs>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="9" />
        <motion.circle cx="50" cy="50" r={r} fill="none" stroke="url(#ringGold)" strokeWidth="9" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct) }} transition={{ duration: 1.2, ease: [.2, .7, .2, 1] }} />
      </svg>
      <div className="text-center">
        <p className="font-display text-3xl font-bold num">{Math.round(pct * 100)}%</p>
        <p className="text-muted text-xs mt-0.5">{label}</p>
      </div>
    </div>
  );
}

function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
export function short(n: number) {
  if (n >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${+(n / 1e3).toFixed(0)}K`;
  return String(Math.round(n));
}
