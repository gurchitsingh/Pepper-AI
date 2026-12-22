import { Link } from "react-router-dom";
import { FileText, Link2, Mic, PenLine, PlayCircle, RotateCw } from "lucide-react";
import type { SavedItem } from "../../api/types";
import { relativeTime } from "../../lib/format";

const ICON: Record<string, typeof FileText> = {
  note: PenLine,
  youtube: PlayCircle,
  voice_note: Mic,
  document: FileText,
};

const STATUS: Record<SavedItem["status"], [string, string]> = {
  ready: ["Ready", "text-success"],
  pending: ["Queued", "text-text-secondary"],
  processing: ["Reading", "text-accent-ink"],
  failed: ["Failed", "text-error"],
};

export function RecentSaves({ items, onRetry }: { items: SavedItem[]; onRetry: (id: string) => void }) {
  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-text-primary text-lg font-semibold">Recent saves</h2>
        <Link to="/library" className="h-11 flex items-center text-accent-ink text-sm font-medium">
          View all
        </Link>
      </div>
      {items.length === 0 && <p className="text-text-secondary text-sm">Your saves show up here.</p>}
      <ul className="flex flex-col divide-y divide-line">
        {items.map((item) => {
          const Icon = ICON[item.source_type] ?? Link2;
          const [label, color] = STATUS[item.status];
          return (
            <li key={item.id} className="flex items-center gap-3">
              <Link to={`/library/${item.id}`} className="flex-1 min-w-0 flex items-center gap-3 py-3">
                <span className="w-9 h-9 shrink-0 rounded-xl bg-tint text-accent-ink flex items-center justify-center">
                  <Icon size={17} strokeWidth={1.75} />
                </span>
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="text-text-primary text-sm font-medium truncate">
                    {item.title ?? item.source_url ?? (item.source_type === "voice_note" ? "Voice note" : "Untitled")}
                  </span>
                  <span className="text-text-secondary text-xs">
                    {relativeTime(item.created_at)}, <span className={color}>{label}</span>
                  </span>
                  {item.failure_reason && <span className="text-error text-xs line-clamp-2 break-words">{item.failure_reason}</span>}
                </span>
              </Link>
              {item.status === "failed" && (
                <button onClick={() => onRetry(item.id)} aria-label="Retry" className="w-11 h-11 shrink-0 flex items-center justify-center text-accent-ink">
                  <RotateCw size={18} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
