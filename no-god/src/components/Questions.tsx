import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Atom, Brain, ChevronDown, Flame, Infinity as InfinityIcon, Scale, Sparkles, type LucideIcon } from "lucide-react";
import Reveal from "./Reveal";

type Item = { icon: LucideIcon; tag: string; q: string; en: string; a: string };

const ITEMS: Item[] = [
  {
    icon: InfinityIcon, tag: "السببية", en: "Who caused the cause?",
    q: "إن كان لكل شيء خالق، فمن خلق الخالق؟",
    a: "حجة «العلّة الأولى» تفترض أن كل شيء يحتاج إلى سبب، ثم تستثني شيئاً واحداً بلا دليل. إن جاز أن يوجد شيء بلا سبب، فلماذا لا يكون الكون نفسه — أو ما سبقه في الفيزياء — هو ذلك الشيء؟ إضافة إله لا تحلّ اللغز، بل تؤجّله خطوة.",
  },
  {
    icon: Flame, tag: "مشكلة الشر", en: "The problem of evil",
    q: "لماذا يوجد ألم لا معنى له في عالم يُقال إنه من صنع إله رحيم؟",
    a: "طفل يموت بالسرطان، وزلزال يبتلع مدينة، وملايين السنين من افتراس الكائنات بعضها لبعض قبل ظهور البشر. إن كان الإله قادراً على منع ذلك ولم يفعل فليس رحيماً، وإن أراد ولم يقدر فليس قادراً. العالم يبدو تماماً كما نتوقعه لو لم يكن هناك أحد يراقب.",
  },
  {
    icon: Scale, tag: "الأخلاق", en: "Euthyphro’s dilemma",
    q: "هل الخير خيرٌ لأن الإله أمر به، أم أمر به لأنه خير؟",
    a: "إن كان الخير مجرد أمر، فالأخلاق اعتباطية ويمكن أن يصبح الظلم فضيلة بأمر. وإن كان الإله يأمر بالخير لأنه خير، فالخير مستقل عنه ونستطيع معرفته بالعقل والتعاطف وحدهما. في الحالتين، لا نحتاج إلى إله لنكون أخلاقيين.",
  },
  {
    icon: Atom, tag: "الكون", en: "Why is there something rather than nothing?",
    q: "لماذا يوجد شيء بدلاً من لا شيء؟",
    a: "سؤال عميق ومفتوح. لكن قول «لا نعرف بعد» أصدق من اختراع جواب. العلم حوّل أسئلة كثيرة كانت «ألغازاً إلهية» — البرق، المرض، أصل الأنواع — إلى معرفة. الفجوات في فهمنا ليست دليلاً على أي شيء سوى أن البحث لم ينتهِ.",
  },
  {
    icon: Brain, tag: "الوعي", en: "Where does the self live?",
    q: "إن كانت الروح منفصلة عن الدماغ، فلماذا يغيّر تلفُ الدماغ الشخصية؟",
    a: "إصابة في الفص الجبهي قد تحوّل إنساناً لطيفاً إلى عدواني، والزهايمر يمحو الذاكرة والهوية تدريجياً، والتخدير يطفئ الوعي ثم يعيده. كل ما نسميه «النفس» يتبع حالة الدماغ بدقة. لا يبقى للروح المنفصلة دور تفسيري.",
  },
  {
    icon: Sparkles, tag: "المعنى", en: "Meaning without a script",
    q: "إن لم يكن للحياة معنى مُعطى من الأعلى، فما معناها؟",
    a: "المعنى الذي تصنعه بنفسك ليس أقل قيمة من معنى مفروض عليك — بل أكثر. الحب، والمعرفة، والفن، وتخفيف ألم الآخرين، لا تحتاج إلى وعد بمكافأة بعد الموت. حياة واحدة محدودة تجعل كل لحظة فيها أثمن، لا أرخص.",
  },
];

export default function Questions() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {ITEMS.map((it, n) => {
        const isOpen = open === n;
        const Icon = it.icon;
        return (
          <Reveal key={n} delay={(n % 2) * 0.08}>
            <div className={`glass group h-full rounded-3xl transition-colors duration-500 ${isOpen ? "border-violet-glow/40" : "hover:border-white/20"}`}>
              <button
                type="button" onClick={() => setOpen(isOpen ? null : n)} aria-expanded={isOpen}
                className="flex w-full items-start gap-4 p-5 text-start sm:p-7"
              >
                <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl border transition-all duration-500 ${isOpen ? "border-blood/60 bg-blood/15 text-rose-300 shadow-[0_0_24px_rgba(225,29,72,0.35)]" : "border-white/10 bg-white/5 text-violet-300"}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="text-rose-300/80">{it.tag}</span>
                    <span className="latin font-mono text-[10px] uppercase tracking-widest text-white/30">{it.en}</span>
                  </span>
                  <span className="block text-lg font-semibold leading-relaxed text-white sm:text-xl">{it.q}</span>
                </span>
                <ChevronDown className={`mt-1 h-5 w-5 shrink-0 text-white/40 transition-transform duration-500 ${isOpen ? "rotate-180 text-white" : ""}`} />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden"
                  >
                    <p className="px-5 pb-7 leading-loose text-white/65 sm:px-7 sm:ps-[5.75rem]">{it.a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </Reveal>
        );
      })}
    </div>
  );
}
