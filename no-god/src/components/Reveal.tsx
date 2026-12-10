import { motion, type HTMLMotionProps } from "framer-motion";

export default function Reveal({ delay = 0, children, ...rest }: HTMLMotionProps<"div"> & { delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 28, filter: "blur(8px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.9, delay, ease: [0.16, 1, 0.3, 1] }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function SectionTitle({ eyebrow, ar, en }: { eyebrow: string; ar: string; en: string }) {
  return (
    <Reveal className="mb-10 text-center sm:mb-14">
      <p className="eyebrow latin mb-4">{eyebrow}</p>
      <h2 className="text-3xl font-bold leading-tight text-white sm:text-4xl md:text-5xl">{ar}</h2>
      <p className="latin mt-3 font-display text-sm tracking-[0.2em] text-white/40 uppercase">{en}</p>
      <div className="hairline mx-auto mt-8 w-40" />
    </Reveal>
  );
}
