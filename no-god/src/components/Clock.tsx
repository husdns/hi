import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Orbit, Radio } from "lucide-react";

const pad = (n: number) => String(n).padStart(2, "0");
const UNIVERSE_AGE_YEARS = 13.787e9; // Planck 2018: 13.787 ± 0.020 Gyr

export default function Clock({ intervalMinutes = 10 }: { intervalMinutes?: number }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let t: number;
    const tick = () => { setNow(new Date()); t = window.setTimeout(tick, 1000 - (Date.now() % 1000)); };
    tick();
    return () => clearTimeout(t);
  }, []);

  const h = now.getHours(), m = now.getMinutes(), s = now.getSeconds();
  const period = intervalMinutes * 60_000;
  const msLeft = period - (now.getTime() % period); // cron fires on UTC multiples of 10 min
  const left = Math.ceil(msLeft / 1000);
  const progress = 1 - msLeft / period;
  const dateAr = new Intl.DateTimeFormat("ar-u-nu-latn", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  const dateEn = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }).format(now).toUpperCase();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const R = 46, C = 2 * Math.PI * R;

  return (
    <div className="glass relative overflow-hidden rounded-3xl p-6 sm:p-8">
      <div className="absolute -left-20 -top-20 h-56 w-56 rounded-full bg-violet-glow/10 blur-3xl" />
      <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:justify-between">
        <div className="text-center sm:text-start">
          <p className="eyebrow mb-3">local time · {tz}</p>
          <div className="latin flex items-baseline justify-center gap-1 font-mono text-5xl font-light tabular-nums text-white sm:justify-start sm:text-6xl md:text-7xl">
            <span className="neon-text-violet">{pad(h)}</span>
            <motion.span animate={{ opacity: [1, 0.15, 1] }} transition={{ duration: 1, repeat: Infinity }} className="text-blood">:</motion.span>
            <span className="neon-text-violet">{pad(m)}</span>
            <span className="ms-1 text-2xl text-white/45 sm:text-3xl">{pad(s)}</span>
          </div>
          <p className="mt-3 text-base text-white/80">{dateAr}</p>
          <p className="latin mt-1 font-mono text-xs tracking-[0.25em] text-white/40">{dateEn}</p>
        </div>

        <div className="flex items-center gap-5">
          <div className="relative h-28 w-28 shrink-0">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
              <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
              <circle cx="50" cy="50" r={R} fill="none" stroke="url(#clk)" strokeWidth="3" strokeLinecap="round"
                strokeDasharray={C} strokeDashoffset={C * (1 - progress)} style={{ transition: "stroke-dashoffset 1s linear" }} />
              <defs>
                <linearGradient id="clk"><stop offset="0" stopColor="#e11d48" /><stop offset="1" stopColor="#a855f7" /></linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 grid place-items-center text-center">
              <div>
                <Radio className="mx-auto mb-1 h-4 w-4 text-blood" aria-hidden />
                <span className="latin font-mono text-lg tabular-nums">{pad(Math.floor(left / 60))}:{pad(left % 60)}</span>
              </div>
            </div>
          </div>
          <div className="max-w-[11rem] text-sm leading-relaxed text-white/60">
            <p className="text-white/85">الإرسال القادم</p>
            <p className="latin text-xs text-white/40">next transmission</p>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-white/45">
              <Orbit className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>عمر الكون ≈ <span className="latin">{(UNIVERSE_AGE_YEARS / 1e9).toFixed(3)}</span> مليار سنة</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
