import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { Activity, ArrowDown, BellRing, Hourglass, Radio, Send, Users } from "lucide-react";
import Starfield from "./components/Starfield";
import { LogoMark, Wordmark } from "./components/Logo";
import Clock from "./components/Clock";
import Reveal, { SectionTitle } from "./components/Reveal";
import NotifyPanel from "./components/NotifyPanel";
import Quotes from "./components/Quotes";
import Questions from "./components/Questions";
import CosmicCalendar from "./components/CosmicCalendar";
import { useStats } from "./lib/useStats";

const fmt = new Intl.NumberFormat("en-US");

function relTime(ts: number | null) {
  if (!ts) return "—";
  const s = Math.max(0, Math.round(Date.now() / 1000 - ts));
  if (s < 60) return `قبل ${s} ث`;
  if (s < 3600) return `قبل ${Math.round(s / 60)} د`;
  if (s < 86400) return `قبل ${Math.round(s / 3600)} س`;
  return `قبل ${Math.round(s / 86400)} يوم`;
}

const NAV = [
  { href: "#notify", ar: "الإشعارات" },
  { href: "#quotes", ar: "اقتباسات" },
  { href: "#questions", ar: "أسئلة" },
  { href: "#cosmos", ar: "الكون" },
];

function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [0, 160]);
  const opacity = useTransform(scrollYProgress, [0, 0.8], [1, 0]);
  const words = ["لا", "إله.", "فقط", "الكون."];

  return (
    <section ref={ref} className="relative flex min-h-[100svh] items-center justify-center px-5 pb-16 pt-28">
      <motion.div style={{ y, opacity }} className="relative z-10 mx-auto max-w-5xl text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.6, rotate: -40 }} animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }}
          className="relative mx-auto mb-8 h-28 w-28 sm:h-36 sm:w-36"
        >
          <div className="absolute inset-0 animate-pulse rounded-full bg-violet-glow/25 blur-3xl" />
          <motion.div animate={{ rotate: 360 }} transition={{ duration: 60, repeat: Infinity, ease: "linear" }} className="absolute -inset-4 rounded-full border border-dashed border-white/10" />
          <LogoMark size={144} className="relative h-full w-full" />
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, letterSpacing: "0.9em", filter: "blur(14px)" }}
          animate={{ opacity: 1, letterSpacing: "0.22em", filter: "blur(0px)" }}
          transition={{ duration: 1.8, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="latin bg-gradient-to-b from-white via-white to-violet-300/60 bg-clip-text font-display text-[17vw] font-bold leading-none text-transparent sm:text-[9rem] md:text-[11rem]"
          style={{ paddingInlineStart: "0.22em" }}
        >
          NO GOD
        </motion.h1>

        <h2 className="mt-8 flex flex-wrap justify-center gap-x-[0.35em] text-3xl font-bold leading-tight sm:text-5xl md:text-6xl">
          {words.map((w, n) => (
            <motion.span key={n}
              initial={{ opacity: 0, y: 30, filter: "blur(10px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ delay: 0.9 + n * 0.16, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
              className={n === 1 ? "neon-text-blood text-rose-400" : n === 3 ? "neon-text-violet text-violet-200" : "text-white"}
            >{w}</motion.span>
          ))}
        </h2>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.7, duration: 1.2 }}
          className="latin mt-5 font-display text-sm uppercase tracking-[0.3em] text-white/45 sm:text-base">
          No gods. Only the cosmos — and the courage to ask.
        </motion.p>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.9, duration: 1.2 }}
          className="mx-auto mt-7 max-w-2xl text-base leading-loose text-white/60 sm:text-lg">
          نحن غبار نجوم تعلّم أن يفكّر. لا أحد يراقب من الأعلى، ولا أحد سيُنقذنا — وهذا بالضبط ما يجعل العقل والرحمة مسؤوليتنا نحن.
        </motion.p>

        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 2.2, duration: 0.9 }}
          className="mt-10 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
          <a href="#notify" className="group relative inline-flex min-h-14 items-center justify-center gap-2.5 overflow-hidden rounded-2xl bg-gradient-to-l from-blood via-fuchsia-700 to-violet-deep px-8 text-base font-semibold text-white shadow-[0_18px_50px_-12px_rgba(185,28,60,0.7)] transition hover:shadow-[0_22px_60px_-10px_rgba(168,85,247,0.7)]">
            <BellRing className="h-5 w-5" /> فعّل الإشعارات
          </a>
          <a href="#quotes" className="glass inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl px-8 text-base text-white/80 transition hover:text-white">
            اقرأ، ثم شكّ
          </a>
        </motion.div>
      </motion.div>

      <motion.a href="#pulse" aria-label="انزل"
        initial={{ opacity: 0 }} animate={{ opacity: 1, y: [0, 8, 0] }} transition={{ delay: 2.6, y: { duration: 2, repeat: Infinity } }}
        className="absolute bottom-6 left-1/2 -translate-x-1/2 text-white/40 hover:text-white">
        <ArrowDown className="h-5 w-5" />
      </motion.a>
    </section>
  );
}

function Stat({ icon: Icon, value, label, en, testId }: { icon: typeof Users; value: string; label: string; en: string; testId?: string }) {
  return (
    <div className="glass group relative overflow-hidden rounded-3xl p-5 sm:p-6">
      <div className="absolute -left-10 -top-10 h-28 w-28 rounded-full bg-violet-glow/10 blur-2xl transition-opacity group-hover:opacity-100" />
      <Icon className="relative mb-4 h-5 w-5 text-violet-300" />
      <p className="latin relative font-mono text-3xl font-light tabular-nums text-white sm:text-4xl" data-testid={testId}>{value}</p>
      <p className="relative mt-2 text-sm text-white/70">{label}</p>
      <p className="latin relative font-mono text-[10px] uppercase tracking-widest text-white/30">{en}</p>
    </div>
  );
}

export default function Landing() {
  const { stats, failed, refresh } = useStats();
  const v = (n: number | undefined) => (stats ? fmt.format(n ?? 0) : failed ? "—" : "···");

  return (
    <div className="grain relative min-h-dvh overflow-x-clip">
      <Starfield />

      <header className="fixed inset-x-0 top-0 z-50">
        <div className="mx-auto mt-3 flex max-w-6xl items-center justify-between gap-4 rounded-2xl border border-white/[0.06] bg-void/50 px-4 py-3 backdrop-blur-xl sm:mx-4 sm:px-6 lg:mx-auto">
          <a href="#" className="text-sm text-white sm:text-base" aria-label="NO GOD"><Wordmark /></a>
          <nav className="hidden items-center gap-7 text-sm text-white/55 md:flex">
            {NAV.map((n) => <a key={n.href} href={n.href} className="transition hover:text-white">{n.ar}</a>)}
          </nav>
          <a href="#notify" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-blood/50 bg-blood/15 px-4 text-sm text-rose-100 transition hover:bg-blood/30">
            <BellRing className="h-4 w-4" /> <span className="hidden sm:inline">اشترك</span>
          </a>
        </div>
      </header>

      <main>
        <Hero />

        <section id="pulse" className="mx-auto max-w-6xl scroll-mt-28 px-4 py-16 sm:px-6 sm:py-24">
          <SectionTitle eyebrow="// the pulse" ar="الزمن لا ينتظر أحداً" en="Time · Signal · Count" />
          <Reveal><Clock intervalMinutes={stats?.intervalMinutes ?? 10} /></Reveal>
          <Reveal delay={0.1} className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Stat icon={Users} value={v(stats?.subscribers)} label="مشترك نشط بالإشعارات" en="active subscribers" testId="stat-subscribers" />
            <Stat icon={Send} value={v(stats?.totalSent)} label="إشعار تم إيصاله" en="notifications delivered" testId="stat-sent" />
            <Stat icon={Radio} value={stats ? (stats.enabled ? "ON" : "OFF") : "···"} label="حالة البث الدوري" en="broadcast" />
            <Stat icon={Hourglass} value={stats ? relTime(stats.lastRunAt) : "···"} label="آخر دورة إرسال" en="last cron run" />
          </Reveal>
          {failed && <p className="mt-3 flex items-center justify-center gap-2 text-xs text-white/35"><Activity className="h-3.5 w-3.5" /> تعذّر جلب الإحصائيات الحية.</p>}
        </section>

        <section id="notify" className="mx-auto max-w-6xl scroll-mt-28 px-4 py-16 sm:px-6 sm:py-24">
          <SectionTitle eyebrow="// transmission" ar="خرب الله — في جيبك" en="Web Push · every ten minutes" />
          <Reveal><NotifyPanel onChange={refresh} /></Reveal>
        </section>

        <section id="quotes" className="mx-auto max-w-6xl scroll-mt-28 px-4 py-16 sm:px-6 sm:py-24">
          <SectionTitle eyebrow="// voices" ar="عقول سبقتنا إلى الشك" en="Voices of doubt" />
          <Quotes />
        </section>

        <section id="questions" className="mx-auto max-w-6xl scroll-mt-28 px-4 py-16 sm:px-6 sm:py-24">
          <SectionTitle eyebrow="// inquiry" ar="أسئلة لا يجيب عنها الإيمان" en="Questions on existence" />
          <Questions />
        </section>

        <section id="cosmos" className="mx-auto max-w-6xl scroll-mt-28 px-4 py-16 sm:px-6 sm:py-24">
          <SectionTitle eyebrow="// scale" ar="التقويم الكوني" en="The cosmic calendar" />
          <CosmicCalendar />
        </section>

        <section className="mx-auto max-w-4xl px-4 py-20 text-center sm:px-6 sm:py-28">
          <Reveal>
            <p className="text-3xl font-bold leading-[1.6] text-white sm:text-5xl sm:leading-[1.5]">
              الكون لا يدين لنا بمعنى.
              <br />
              <span className="bg-gradient-to-l from-rose-400 to-violet-300 bg-clip-text text-transparent">نحن من نصنعه.</span>
            </p>
          </Reveal>
        </section>
      </main>

      <footer className="relative border-t border-white/[0.06] bg-black/40 backdrop-blur-xl">
        <div className="hairline absolute inset-x-0 top-0" />
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Wordmark className="text-lg text-white" />
            <p className="mt-5 max-w-sm text-sm leading-loose text-white/50">
              مساحة للعقل الحر والشك المنهجي والعلمانية. لا عقائد هنا — فقط أسئلة، وأدلة، وكون شاسع لا يهتم.
            </p>
          </div>
          <div>
            <p className="eyebrow latin mb-4">explore</p>
            <ul className="space-y-3 text-sm text-white/60">
              {NAV.map((n) => <li key={n.href}><a href={n.href} className="transition hover:text-white">{n.ar}</a></li>)}
            </ul>
          </div>
          <div>
            <p className="eyebrow latin mb-4">signal</p>
            <ul className="space-y-3 text-sm text-white/60">
              <li className="flex items-center gap-2"><Users className="h-4 w-4 text-violet-300/70" /> <span className="latin">{v(stats?.subscribers)}</span> مشترك</li>
              <li className="flex items-center gap-2"><Send className="h-4 w-4 text-violet-300/70" /> <span className="latin">{v(stats?.totalSent)}</span> إشعار</li>
              <li className="text-xs leading-relaxed text-white/40">تستطيع إيقاف الإشعارات أو حذف اشتراكك نهائياً في أي وقت من قسم الإشعارات.</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/[0.05]">
          <div className="latin mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-5 py-6 font-mono text-[11px] uppercase tracking-widest text-white/30 sm:flex-row sm:px-6">
            <span>© {new Date().getFullYear()} NO GOD</span>
            <span>reason · doubt · cosmos</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
