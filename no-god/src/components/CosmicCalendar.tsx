import { motion } from "framer-motion";
import Reveal from "./Reveal";

// Carl Sagan's "Cosmic Calendar": 13.8 billion years squeezed into one year.
// Dates computed as (13.8e9 - age) / 13.8e9 * 365 days.
const EVENTS = [
  { at: 0, date: "1 يناير", title: "الانفجار العظيم", sub: "قبل 13.8 مليار سنة" },
  { at: 0.181, date: "7 مارس", title: "تشكّل درب التبانة", sub: "قبل ~11.3 مليار سنة" },
  { at: 0.667, date: "31 أغسطس", title: "ولادة الشمس", sub: "قبل 4.6 مليار سنة" },
  { at: 0.725, date: "21 سبتمبر", title: "أول حياة على الأرض", sub: "قبل ~3.8 مليار سنة" },
  { at: 0.995, date: "30 ديسمبر", title: "انقراض الديناصورات", sub: "قبل 66 مليون سنة" },
  { at: 1, date: "31 ديسمبر · 23:48", title: "ظهور الإنسان العاقل", sub: "قبل ~300 ألف سنة" },
];

export default function CosmicCalendar() {
  return (
    <Reveal>
      <div className="glass overflow-hidden rounded-[2rem] p-6 sm:p-10">
        <p className="max-w-2xl leading-loose text-white/60">
          لو ضغطنا عمر الكون كله في سنة واحدة، لظهر الإنسان قبل منتصف ليلة 31 ديسمبر باثنتي عشرة دقيقة.
          وكل التاريخ المكتوب — كل الأنبياء والإمبراطوريات والكتب المقدسة — يقع في آخر <span className="text-rose-300">12 ثانية</span>.
        </p>

        <div className="relative mt-10 hidden sm:block" dir="ltr">
          <div className="hairline h-[2px]" />
          {EVENTS.map((e, n) => (
            <motion.div
              key={n}
              initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
              transition={{ delay: 0.15 * n, duration: 0.6 }}
              className="absolute top-0 -translate-x-1/2"
              style={{ left: `${Math.min(97, Math.max(3, e.at * 100))}%` }}
            >
              <span className={`absolute -top-[5px] left-1/2 h-3 w-3 -translate-x-1/2 rounded-full ${n === EVENTS.length - 1 ? "bg-blood shadow-[0_0_16px_#e11d48]" : "bg-violet-glow shadow-[0_0_12px_#a855f7]"}`} />
            </motion.div>
          ))}
          <div className="mt-8 grid grid-cols-6 gap-3" dir="rtl">
            {EVENTS.map((e, n) => (
              <div key={n} className="text-center">
                <p className="text-xs text-violet-300/80">{e.date}</p>
                <p className="mt-1 text-sm font-semibold text-white/90">{e.title}</p>
                <p className="mt-0.5 text-[11px] text-white/40">{e.sub}</p>
              </div>
            ))}
          </div>
        </div>

        <ol className="relative mt-8 space-y-5 border-s border-white/10 ps-6 sm:hidden">
          {EVENTS.map((e, n) => (
            <li key={n} className="relative">
              <span className={`absolute -start-[31px] top-1.5 h-2.5 w-2.5 rounded-full ${n === EVENTS.length - 1 ? "bg-blood shadow-[0_0_12px_#e11d48]" : "bg-violet-glow shadow-[0_0_10px_#a855f7]"}`} />
              <p className="text-xs text-violet-300/80">{e.date}</p>
              <p className="text-base font-semibold text-white/90">{e.title}</p>
              <p className="text-xs text-white/40">{e.sub}</p>
            </li>
          ))}
        </ol>
      </div>
    </Reveal>
  );
}
