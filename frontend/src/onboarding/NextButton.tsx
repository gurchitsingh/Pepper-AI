import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, LoaderCircle } from "lucide-react";

interface NextButtonProps {
  label: string;
  onClick?: () => void;
  type?: "button" | "submit";
  disabled?: boolean;
  busy?: boolean;
  arrow?: boolean;
}

/** The one primary button on every onboarding and sign-in screen. */
export function NextButton({ label, onClick, type = "button", disabled, busy, arrow }: NextButtonProps) {
  const reduceMotion = useReducedMotion();
  const [presses, setPresses] = useState(0);
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy}
      onClick={() => {
        setPresses((n) => n + 1);
        onClick?.();
      }}
      className="btn-accent flex h-[52px] w-full shrink-0 items-center justify-center gap-2 overflow-hidden rounded-full font-semibold transition-[scale,opacity] duration-150 outline-offset-4 focus-visible:outline-2 focus-visible:outline-accent active:scale-[0.97] disabled:opacity-45 disabled:active:scale-100"
    >
      {busy && <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />}
      {label}
      {arrow && !disabled && !busy && (
        <motion.span
          key={presses}
          aria-hidden="true"
          initial={false}
          animate={presses && !reduceMotion ? { x: [0, 18, -18, 0], opacity: [1, 0, 0, 1] } : undefined}
          transition={{ duration: 0.35 }}
        >
          <ArrowRight size={18} />
        </motion.span>
      )}
    </button>
  );
}
