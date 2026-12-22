import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Marky } from "../components/marky/Marky";
import { MarkyBubble } from "../components/marky/MarkyBubble";
import { EASE_OUT } from "../lib/motion";

const LAUNCH_DURATION_MS = 1800;

/** Splash: Marky drops in, says hello, and hands over to the right first screen. */
export function Launch({ onDone }: { onDone: () => void }) {
  const reduceMotion = useReducedMotion();
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });

  useEffect(() => {
    const timer = setTimeout(() => onDoneRef.current(), LAUNCH_DURATION_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-bg pb-24"
    >
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: reduceMotion ? 0 : 0.5, duration: 0.2 }}
        className="mb-7"
      >
        <MarkyBubble text="Hi, I'm Marky!" />
      </motion.div>
      <motion.div
        initial={reduceMotion ? false : { y: -420, scaleY: 1 }}
        animate={{ y: 0, scaleY: [1, 1, 0.88, 1.03, 1] }}
        transition={{
          y: { duration: 0.35, ease: "easeIn" },
          scaleY: { duration: reduceMotion ? 0 : 0.65, times: [0, 0.54, 0.7, 0.86, 1] },
        }}
        style={{ originY: 1 }}
      >
        <Marky expression="Hello" size={140} />
      </motion.div>
      <motion.h1
        initial={reduceMotion ? false : { clipPath: "inset(0 100% 0 0)" }}
        animate={{ clipPath: "inset(0 0% 0 0)" }}
        transition={{ delay: 0.4, duration: 0.45, ease: EASE_OUT }}
        className="mt-6 font-heading text-[40px] font-semibold leading-tight text-text-primary"
      >
        Pepper
      </motion.h1>
    </motion.div>
  );
}
