import { motion } from "framer-motion";
import { RotateCw, X } from "lucide-react";

interface StatusCardProps {
  state: "reading" | "failed";
  message?: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

/** The small card above the bar. Wave B places Marky (64px) at its left edge. */
export function StatusCard({ state, message, onRetry, onDismiss }: StatusCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      role={state === "failed" ? "alert" : "status"}
      className="glass-card rounded-2xl p-4 flex items-center gap-3 pointer-events-auto"
    >
      <div className="flex-1 min-w-0">
        <p className="text-text-primary text-sm font-medium">
          {state === "reading" ? "Reading it..." : "That didn't save."}
        </p>
        {message && <p className="text-text-secondary text-sm line-clamp-2 break-words">{message}</p>}
      </div>
      {onRetry && (
        <button onClick={onRetry} className="h-11 px-4 rounded-full btn-accent text-sm font-medium flex items-center gap-2">
          <RotateCw size={16} /> Retry
        </button>
      )}
      {onDismiss && (
        <button onClick={onDismiss} aria-label="Dismiss" className="w-11 h-11 shrink-0 flex items-center justify-center text-text-secondary">
          <X size={18} />
        </button>
      )}
    </motion.div>
  );
}
