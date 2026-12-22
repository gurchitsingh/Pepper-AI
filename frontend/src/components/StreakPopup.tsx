import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import type { StreakDay } from "../pages/streak";
import { DURATION_ENTER, EASE_OUT } from "../lib/motion";

interface StreakPopupProps {
  streak: number;
  week: StreakDay[];
  firstName: string;
  onContinue: () => void;
}

/** Seconds to wait before today's dot fills in. */
const FILL_DELAY = 0.45;

export function StreakPopup({ streak, week, firstName, onContinue }: StreakPopupProps) {
  const reducedMotion = useReducedMotion();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const savedToday = week.some((d) => d.isToday && d.saved);

  useEffect(() => {
    buttonRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Haptic on today's dot. Browsers may ignore it (iOS, or no tap yet).
    const timer = savedToday
      ? setTimeout(() => navigator.vibrate?.(20), reducedMotion ? 0 : FILL_DELAY * 1000)
      : undefined;
    return () => {
      document.body.style.overflow = overflow;
      clearTimeout(timer);
    };
  }, [savedToday, reducedMotion]);

  const days = `${streak} ${streak === 1 ? "day" : "days"} in a row`;

  // Portalled to body so it covers the header and bottom bar.
  return createPortal(
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Your streak"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: DURATION_ENTER, ease: EASE_OUT } }}
      // Continue is the only control, so keep keyboard focus on it.
      onKeyDown={(e) => {
        if (e.key === "Escape") onContinue();
        if (e.key === "Tab") e.preventDefault();
      }}
      className="fixed inset-0 z-[70] bg-bg flex flex-col px-5 pt-[env(safe-area-inset-top)] pb-[calc(env(safe-area-inset-bottom)+20px)]"
    >
      <div className="flex-1 flex flex-col items-center justify-center gap-8 w-full max-w-sm mx-auto">
        <span className="font-heading text-accent-ink text-[120px] leading-none font-bold">{streak}</span>

        <div className="grid grid-cols-7 gap-2 w-full">
          {week.map((day, i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <span className="text-text-secondary text-xs font-medium">{day.letter}</span>
              <span
                className={`relative w-9 h-9 rounded-full border ${day.isToday ? "border-accent" : "border-line"}`}
                aria-label={day.saved ? "Saved" : "No save"}
                role="img"
              >
                {day.saved && (
                  <motion.span
                    className="absolute inset-0 rounded-full bg-accent"
                    initial={day.isToday && !reducedMotion ? { scale: 0 } : false}
                    animate={{ scale: 1 }}
                    transition={{ delay: FILL_DELAY, type: "spring", damping: 14, stiffness: 260 }}
                  />
                )}
              </span>
            </div>
          ))}
        </div>

        <p className="text-text-primary text-base text-center">
          {days}
          {firstName ? `, ${firstName}` : ""}.
        </p>
      </div>

      <motion.button
        ref={buttonRef}
        type="button"
        onClick={onContinue}
        whileTap={{ scale: 0.97 }}
        className="btn-accent w-full max-w-sm mx-auto h-[52px] shrink-0 rounded-full font-medium"
      >
        Continue
      </motion.button>
    </motion.div>,
    document.body,
  );
}
