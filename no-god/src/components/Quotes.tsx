import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Quote } from "lucide-react";
import Reveal from "./Reveal";

type Q = { ar: string; en?: string; who: string; whoEn: string; src: string };

// Sourced quotations. Arabic renderings of non-Arabic quotes are our own translations.
const QUOTES: Q[] = [
  {
    ar: "اثنانِ أهلُ الأرضِ: ذو عقلٍ بلا دينٍ، وآخرُ ديِّنٌ لا عقلَ لَهْ",
    who: "أبو العلاء المعرّي", whoEn: "Abu al-ʿAlāʾ al-Maʿarri", src: "اللزوميات",
  },
  {
    ar: "كذبَ الظنُّ، لا إمامَ سوى العقلِ مُشيراً في صبحِه والمساءِ",
    who: "أبو العلاء المعرّي", whoEn: "Abu al-ʿAlāʾ al-Maʿarri", src: "اللزوميات",
  },
  {
    ar: "ما يمكن ادّعاؤه بلا دليل، يمكن رفضه بلا دليل.",
    en: "What can be asserted without evidence can also be dismissed without evidence.",
    who: "كريستوفر هيتشنز", whoEn: "Christopher Hitchens", src: "God Is Not Great, 2007",
  },
  {
    ar: "الادعاءات الاستثنائية تتطلب أدلة استثنائية.",
    en: "Extraordinary claims require extraordinary evidence.",
    who: "كارل ساغان", whoEn: "Carl Sagan", src: "Cosmos, 1980",
  },
  {
    ar: "مات الإله. ويبقى ميتاً. ونحن من قتله.",
    en: "God is dead. God remains dead. And we have killed him.",
    who: "فريدريش نيتشه", whoEn: "Friedrich Nietzsche", src: "The Gay Science §125, 1882",
  },
  {
    ar: "الموت لا يعني لنا شيئاً؛ فحين نكون لا يكون الموت، وحين يكون الموت لا نكون.",
    en: "Death is nothing to us: when we exist, death is not; and when death exists, we are not.",
    who: "أبيقور", whoEn: "Epicurus", src: "Letter to Menoeceus",
  },
  {
    ar: "يولد العبث من هذه المواجهة بين حاجة الإنسان وصمت العالم غير المعقول.",
    en: "The absurd is born of this confrontation between the human need and the unreasonable silence of the world.",
    who: "ألبير كامو", whoEn: "Albert Camus", src: "The Myth of Sisyphus, 1942",
  },
  {
    ar: "لا جنّة ولا حياة أخرى للحواسيب المعطّلة؛ تلك حكاية خرافية لمن يخافون الظلام.",
    en: "There is no heaven or afterlife for broken-down computers; that is a fairy story for people afraid of the dark.",
    who: "ستيفن هوكينغ", whoEn: "Stephen Hawking", src: "The Guardian, 2011",
  },
  {
    ar: "علّة المتاعب أن الأغبياء في عالمنا واثقون كل الثقة، بينما الأذكياء ممتلئون بالشك.",
    en: "The fundamental cause of the trouble is that in the modern world the stupid are cocksure while the intelligent are full of doubt.",
    who: "برتراند راسل", whoEn: "Bertrand Russell", src: "The Triumph of Stupidity, 1933",
  },
  {
    ar: "نحن طريقة الكون في أن يعرف نفسه.",
    en: "We are a way for the cosmos to know itself.",
    who: "كارل ساغان", whoEn: "Carl Sagan", src: "Cosmos, 1980",
  },
];

export default function Quotes() {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const q = QUOTES[i];

  useEffect(() => {
    if (paused) return;
    const t = window.setTimeout(() => setI((n) => (n + 1) % QUOTES.length), 9000);
    return () => clearTimeout(t);
  }, [i, paused]);

  const go = (d: number) => setI((n) => (n + d + QUOTES.length) % QUOTES.length);

  return (
    <>
      <Reveal>
        <div
          className="glass relative overflow-hidden rounded-[2rem] px-6 py-12 sm:px-14 sm:py-16"
          onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
        >
          <Quote className="absolute right-6 top-6 h-16 w-16 text-violet-glow/15 sm:h-24 sm:w-24" aria-hidden />
          <div className="relative min-h-[15rem] sm:min-h-[13rem]" aria-live="polite">
            <AnimatePresence mode="wait">
              <motion.figure
                key={i}
                initial={{ opacity: 0, y: 18, filter: "blur(10px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -14, filter: "blur(10px)" }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                className="text-center"
              >
                <blockquote className="mx-auto max-w-4xl text-2xl font-semibold leading-[1.7] text-white sm:text-4xl sm:leading-[1.6]">
                  «{q.ar}»
                </blockquote>
                {q.en && <p className="latin mx-auto mt-5 max-w-3xl font-display text-sm italic leading-relaxed text-white/45 sm:text-base">“{q.en}”</p>}
                <figcaption className="mt-7 text-sm">
                  <span className="text-rose-300">{q.who}</span>
                  <span className="latin mx-2 text-white/30">·</span>
                  <span className="latin text-white/40">{q.whoEn}</span>
                  <span className="mt-1 block text-xs text-white/30">{q.src}</span>
                </figcaption>
              </motion.figure>
            </AnimatePresence>
          </div>

          <div className="relative mt-8 flex items-center justify-center gap-4">
            <button type="button" onClick={() => go(-1)} aria-label="الاقتباس السابق" className="grid h-12 w-12 place-items-center rounded-full border border-white/10 text-white/60 transition hover:border-violet-glow/60 hover:text-white">
              <ChevronRight className="h-5 w-5" />
            </button>
            <div className="flex gap-1.5">
              {QUOTES.map((_, n) => (
                <button key={n} type="button" onClick={() => setI(n)} aria-label={`اقتباس ${n + 1}`}
                  className={`h-1.5 rounded-full transition-all duration-500 ${n === i ? "w-8 bg-gradient-to-l from-blood to-violet-glow" : "w-1.5 bg-white/20 hover:bg-white/40"}`} />
              ))}
            </div>
            <button type="button" onClick={() => go(1)} aria-label="الاقتباس التالي" className="grid h-12 w-12 place-items-center rounded-full border border-white/10 text-white/60 transition hover:border-violet-glow/60 hover:text-white">
              <ChevronLeft className="h-5 w-5" />
            </button>
          </div>
        </div>
      </Reveal>
      <p className="mt-4 text-center text-xs text-white/30">الترجمات العربية للنصوص غير العربية من إعدادنا.</p>
    </>
  );
}
