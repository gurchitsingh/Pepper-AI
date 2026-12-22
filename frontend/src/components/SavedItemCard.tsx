import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Check, FileText, Link2, Mic, FileImage, Video } from "lucide-react";
import type { SavedItem } from "../api/types";
import { relativeTime } from "../lib/format";

const TYPE_ICON: Record<string, typeof FileText> = {
  note: FileText,
  article: Link2,
  youtube: Video,
  voice_note: Mic,
  document: FileImage,
  instagram: Link2,
  tiktok: Link2,
  facebook: Link2,
};

const TYPE_LABEL: Record<string, string> = {
  note: "Note",
  article: "Link",
  youtube: "Video",
  voice_note: "Voice",
  document: "Document",
  instagram: "Link",
  tiktok: "Link",
  facebook: "Link",
};

// Used when an item has no URL to name it by.
const UPLOAD_SOURCE: Record<string, string> = {
  note: "Your note",
  voice_note: "Recording",
  document: "Upload",
};

const STATUS_BADGE: Record<SavedItem["status"], string> = {
  ready: "bg-success/15 text-success",
  pending: "bg-text-secondary/15 text-text-secondary",
  processing: "bg-accent/15 text-accent-ink",
  failed: "bg-error/15 text-error",
};

const LONG_PRESS_MS = 450;
const LONG_PRESS_SLOP_PX = 10;

export function itemTitle(item: SavedItem): string {
  if (item.title) return item.title;
  if (item.source_type === "note" && item.transcript) {
    return item.transcript.slice(0, 60) + (item.transcript.length > 60 ? "..." : "");
  }
  return item.source_url ?? `${item.source_type} item`;
}

function itemSource(item: SavedItem): string {
  if (item.source_url) {
    try {
      return new URL(item.source_url).hostname.replace(/^www\./, "");
    } catch {
      // not a parseable URL; fall through
    }
  }
  return UPLOAD_SOURCE[item.source_type] ?? "Upload";
}

function youtubeThumbnail(url: string | null): string | null {
  const id = url?.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/)?.[1];
  return id && /youtu/i.test(url ?? "") ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null;
}

function Thumbnail({ item }: { item: SavedItem }) {
  const [broken, setBroken] = useState(false);
  const Icon = TYPE_ICON[item.source_type] ?? FileText;
  const src = youtubeThumbnail(item.source_url);

  return (
    <div className="w-16 h-16 rounded-xl bg-bg flex items-center justify-center shrink-0 overflow-hidden">
      {src && !broken ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setBroken(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <Icon size={22} strokeWidth={1.5} className="text-accent-ink" />
      )}
    </div>
  );
}

/** Fires once if the pointer is held still; `consume` tells the following click to do nothing. */
function useLongPress(onLongPress: (() => void) | undefined) {
  const timer = useRef<number | undefined>(undefined);
  const origin = useRef({ x: 0, y: 0 });
  const fired = useRef(false);

  const cancel = () => window.clearTimeout(timer.current);
  useEffect(() => cancel, []);

  function fire() {
    cancel();
    if (!onLongPress || fired.current) return;
    fired.current = true;
    onLongPress();
  }

  return {
    consume() {
      const was = fired.current;
      fired.current = false;
      return was;
    },
    handlers: {
      onPointerDown(e: PointerEvent) {
        fired.current = false;
        if (!onLongPress || e.button !== 0) return;
        origin.current = { x: e.clientX, y: e.clientY };
        cancel();
        timer.current = window.setTimeout(fire, LONG_PRESS_MS);
      },
      onPointerMove(e: PointerEvent) {
        if (Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > LONG_PRESS_SLOP_PX) cancel();
      },
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      // Touch browsers open the link menu on a long press; take it over.
      onContextMenu(e: MouseEvent) {
        if (!onLongPress) return;
        e.preventDefault();
        fire();
      },
    },
  };
}

interface SavedItemCardProps {
  item: SavedItem;
  /** Holding the card calls this instead of opening it. */
  onLongPress?: () => void;
  /** While true the card toggles selection instead of opening. */
  selecting?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
}

export function SavedItemCard({ item, onLongPress, selecting = false, selected = false, onToggleSelect }: SavedItemCardProps) {
  const reduceMotion = useReducedMotion();
  const press = useLongPress(selecting ? undefined : onLongPress);
  const typeLabel = TYPE_LABEL[item.source_type] ?? item.source_type;

  const className = `glass-card rounded-2xl w-full h-full flex gap-3 p-3 text-left select-none [-webkit-touch-callout:none] transition-colors ${
    selected ? "!border-accent" : "hover:border-accent/50"
  }`;

  const body = (
    <>
      <Thumbnail item={item} />
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <h3 className="font-heading text-text-primary text-base font-semibold leading-snug line-clamp-2 break-words">
          {itemTitle(item)}
        </h3>
        {item.failure_reason && <p className="text-error text-xs line-clamp-2">{item.failure_reason}</p>}
        <p className="text-text-secondary text-xs truncate">
          {itemSource(item)} &bull; {relativeTime(item.created_at)}
        </p>
        <div className="flex flex-wrap gap-1.5 mt-auto pt-1">
          <span className="text-[10px] font-semibold uppercase tracking-widest px-2 py-0.5 rounded-full bg-tint text-accent-ink">
            {typeLabel}
          </span>
          {item.status !== "ready" && (
            <span className={`text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full ${STATUS_BADGE[item.status]}`}>
              {item.status}
            </span>
          )}
        </div>
      </div>
      {selecting && (
        <span
          aria-hidden
          className={`self-center shrink-0 w-6 h-6 rounded-full border flex items-center justify-center ${
            selected ? "bg-accent border-accent text-accent-contrast" : "border-text-secondary/50"
          }`}
        >
          {selected && <Check size={14} strokeWidth={3} />}
        </span>
      )}
    </>
  );

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.9 }}
      whileTap={reduceMotion ? undefined : { y: -4, scale: 1.02, rotate: -1 }}
      transition={{ duration: 0.25 }}
      // whileTap makes the wrapper focusable; the link or button inside is the real tab stop.
      tabIndex={-1}
      className="min-w-0"
    >
      {selecting ? (
        <button type="button" onClick={onToggleSelect} aria-pressed={selected} className={className}>
          {body}
        </button>
      ) : (
        <Link
          to={`/library/${item.id}`}
          draggable={false}
          onClick={(e) => {
            if (press.consume()) e.preventDefault();
          }}
          {...press.handlers}
          className={className}
        >
          {body}
        </Link>
      )}
    </motion.div>
  );
}
