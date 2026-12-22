import { NavLink } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Home, Library, MessageCircle, Settings, Plus } from "lucide-react";

const NAV_ITEMS = [
  { to: "/", label: "Home", Icon: Home, end: true },
  { to: "/library", label: "Library", Icon: Library, end: false },
];

const NAV_ITEMS_RIGHT = [
  { to: "/chat", label: "Chat", Icon: MessageCircle, end: false },
  { to: "/settings", label: "Settings", Icon: Settings, end: false },
];

function NavItem({ to, label, Icon, end }: { to: string; label: string; Icon: typeof Home; end: boolean }) {
  const reduceMotion = useReducedMotion();

  return (
    <NavLink key={to} to={to} end={end} className="flex-1 min-w-0 flex flex-col items-center gap-1 pt-2" aria-label={label}>
      {({ isActive }) => (
        <motion.span
          whileTap={{ scale: 0.9 }}
          className={`flex flex-col items-center gap-1 transition-colors ${
            isActive ? "text-accent-ink" : "text-text-secondary"
          }`}
        >
          {/* Hops when this tab becomes selected. */}
          <motion.span
            initial={false}
            animate={{ y: isActive && !reduceMotion ? [0, -6, 0] : 0 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
          >
            <Icon size={24} strokeWidth={isActive ? 2.25 : 1.75} />
          </motion.span>
          <span className="text-xs font-medium">{label}</span>
        </motion.span>
      )}
    </NavLink>
  );
}

export function BottomNav() {
  return (
    <nav className="fixed bottom-0 left-0 w-full h-[calc(88px+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] z-50 bg-bg shadow-[0_-1px_0_var(--line)]">
      <div className="flex items-start h-full px-2 pt-1.5 max-w-[600px] mx-auto">
        {NAV_ITEMS.map((item) => (
          <NavItem key={item.to} {...item} />
        ))}
        <div className="flex-1 min-w-0 flex justify-center">
          <NavLink to="/save" aria-label="Save" className="-mt-6">
            <motion.span
              whileTap={{ scale: 0.92 }}
              className="w-14 h-14 rounded-full bg-accent text-accent-contrast shadow-[var(--shadow-button)] flex items-center justify-center"
            >
              <Plus size={26} strokeWidth={1.75} />
            </motion.span>
          </NavLink>
        </div>
        {NAV_ITEMS_RIGHT.map((item) => (
          <NavItem key={item.to} {...item} />
        ))}
      </div>
    </nav>
  );
}
