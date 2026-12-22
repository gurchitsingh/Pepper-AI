import { motion, useReducedMotion } from "framer-motion";

/** Marky's speech bubble: one short line. Announced politely to screen readers. */
export function MarkyBubble({
  text,
  delay = 0,
  className = "",
}: {
  text: string;
  /** Seconds to wait before it pops in, e.g. while he is still moving. */
  delay?: number;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <div role="status" className={className}>
      {text && (
        <motion.p
          key={text}
          initial={reduceMotion ? false : { opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", stiffness: 500, damping: 26, delay }}
          className="inline-block rounded-2xl border border-line bg-[#f7f3e9] px-4 py-2.5 text-[15px] font-semibold leading-snug text-[#1e2a1e]"
          style={{ boxShadow: "var(--shadow-button)" }}
        >
          {text}
        </motion.p>
      )}
    </div>
  );
}
