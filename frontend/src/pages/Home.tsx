import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, animate, motion, useReducedMotion } from "framer-motion";
import {
  MessageCircle,
  PenLine,
  Link2,
  CirclePlay,
  AudioLines,
  FileText,
  Clapperboard,
  Loader2,
  RotateCw,
  X,
} from "lucide-react";
import * as api from "../api/endpoints";
import { ApiError } from "../api/client";
import type { Insights, SavedItem } from "../api/types";
import { computeStreak, lastSevenDays, markStreakSeen, streakSeenToday, type StreakDay } from "./streak";
import { StreakPopup } from "../components/StreakPopup";
import { EASE_OUT } from "../lib/motion";
import { SavedItemCard } from "../components/SavedItemCard";
import { ExpandableSearch } from "../components/ExpandableSearch";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { useAuth } from "../auth/AuthContext";

const listVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
};

const RECENT_FEED_LIMIT = 8;
const CLAUDE_CARD_KEY = "pepper_claude_card_dismissed";

// Numbers roll on the first Home load only, not on every return to the tab.
let numbersRolled = false;

const TYPE_META: Record<string, { label: string; Icon: typeof FileText }> = {
  note: { label: "Note", Icon: PenLine },
  article: { label: "Article", Icon: Link2 },
  youtube: { label: "YouTube", Icon: CirclePlay },
  voice_note: { label: "Voice note", Icon: AudioLines },
  document: { label: "Document", Icon: FileText },
  instagram: { label: "Reel", Icon: Clapperboard },
  tiktok: { label: "Reel", Icon: Clapperboard },
  facebook: { label: "Video", Icon: CirclePlay },
};

const STATUS_META: Record<SavedItem["status"], { label: string; className: string }> = {
  ready: { label: "Ready", className: "text-success" },
  pending: { label: "Queued", className: "text-text-secondary" },
  processing: { label: "Processing", className: "text-accent-ink" },
  failed: { label: "Failed", className: "text-error" },
};

const ASK_TEMPLATES: Record<string, (title: string) => string> = {
  note: (t) => `What did I write about "${t}"?`,
  article: (t) => `What's the key takeaway from "${t}"?`,
  youtube: (t) => `What was "${t}" about?`,
  voice_note: (t) => `What did I say in "${t}"?`,
  document: (t) => `What's in "${t}"?`,
  instagram: (t) => `What did I save from "${t}"?`,
  tiktok: (t) => `What did I save from "${t}"?`,
};

function truncate(text: string, max = 48): string {
  const trimmed = text.trim();
  return trimmed.length > max ? trimmed.slice(0, max).trimEnd() + "…" : trimmed;
}

function itemTitle(item: SavedItem): string {
  if (item.title?.trim()) return item.title.trim();
  if (item.transcript?.trim()) return item.transcript.trim();
  return `${TYPE_META[item.source_type]?.label ?? item.source_type} item`;
}

function askQuestionFor(item: SavedItem): string | null {
  if (item.status !== "ready") return null;
  const title = item.title?.trim() || item.transcript?.trim();
  if (!title) return null;
  const template = ASK_TEMPLATES[item.source_type] ?? ((t: string) => `Tell me about "${t}".`);
  return template(truncate(title));
}

function formatDuration(seconds: number | null): string | null {
  if (seconds == null) return null;
  if (seconds < 90) {
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }
  return `${Math.round(seconds / 60)} min`;
}

function formatTime(iso: string): string {
  return new Date(iso)
    .toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    .toLowerCase();
}

function dayLabel(iso: string): string {
  const date = new Date(iso);
  const startOfDay = (d: Date) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x.getTime();
  };
  const diffDays = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays > 1 && diffDays < 7) return date.toLocaleDateString(undefined, { weekday: "long" });
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function groupByDay(items: SavedItem[]): { label: string; items: SavedItem[] }[] {
  const groups: { label: string; items: SavedItem[] }[] = [];
  for (const item of items) {
    const label = dayLabel(item.created_at);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

function RollingNumber({ value, roll }: { value: number; roll: boolean }) {
  const reducedMotion = useReducedMotion();
  const rolling = roll && !reducedMotion;
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!rolling) return;
    const controls = animate(0, value, {
      duration: 0.8,
      ease: EASE_OUT,
      onUpdate: (v) => setShown(Math.round(v)),
    });
    return () => controls.stop();
  }, [rolling, value]);

  return <>{rolling ? shown : value}</>;
}

function StreakCard({ streak, week, roll }: { streak: number; week: StreakDay[]; roll: boolean }) {
  return (
    <section className="glass-card rounded-2xl p-6 flex flex-col items-center gap-4" aria-label="Streak">
      <div className="flex flex-col items-center gap-1">
        <span className="font-heading text-text-primary text-[56px] leading-none font-bold">
          <RollingNumber value={streak} roll={roll} />
        </span>
        <span className="text-text-secondary text-sm">day streak</span>
      </div>
      <div className="grid grid-cols-7 gap-2 w-full">
        {week.map((day, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <span className="text-text-secondary text-xs font-medium">{day.letter}</span>
            <span
              role="img"
              aria-label={day.saved ? "Saved" : "No save"}
              className={`w-4 h-4 rounded-full border ${
                day.saved ? "bg-accent border-accent" : day.isToday ? "border-accent" : "border-text-secondary/40"
              }`}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

function StatsRow({ insights, roll }: { insights: Insights; roll: boolean }) {
  const thisWeek = insights.trend.slice(-7).reduce((sum, p) => sum + p.count, 0);
  const stats = [
    { label: "Total saves", value: insights.total_items },
    { label: "This week", value: thisWeek },
    { label: "Ready to chat", value: insights.ready_items },
  ];

  return (
    <Link to="/insights" className="grid grid-cols-3 gap-2" aria-label="View insights">
      {stats.map((s) => (
        <div key={s.label} className="glass-card rounded-2xl flex flex-col items-center gap-1 px-2 py-4">
          <span className="font-heading text-text-primary text-[28px] leading-none font-bold">
            <RollingNumber value={s.value} roll={roll} />
          </span>
          <span className="text-text-secondary text-xs text-center">{s.label}</span>
        </div>
      ))}
    </Link>
  );
}

function ClaudeCard() {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(CLAUDE_CARD_KEY) === "1");
  if (dismissed) return null;

  const remember = () => localStorage.setItem(CLAUDE_CARD_KEY, "1");

  return (
    <section className="glass-card rounded-2xl p-4 flex items-center gap-3">
      <span className="flex-1 text-text-primary text-[15px] font-medium leading-snug">Use Pepper inside Claude</span>
      <Link
        to="/connectors"
        onClick={remember}
        className="h-11 px-5 rounded-full border border-accent text-accent-ink text-sm font-medium flex items-center"
      >
        Connect
      </Link>
      <button
        type="button"
        onClick={() => {
          remember();
          setDismissed(true);
        }}
        aria-label="Dismiss"
        className="w-11 h-11 -mr-2 rounded-full flex items-center justify-center text-text-secondary"
      >
        <X size={18} />
      </button>
    </section>
  );
}

function Skeleton({ className }: { className: string }) {
  return <div className={`rounded-2xl bg-surface animate-pulse motion-reduce:animate-none ${className}`} />;
}

function HomeFeedItem({
  item,
  showTime,
  onAsk,
  onRetry,
  retrying,
}: {
  item: SavedItem;
  showTime: boolean;
  onAsk: (item: SavedItem) => void;
  onRetry: (item: SavedItem) => void;
  retrying: boolean;
}) {
  const meta = TYPE_META[item.source_type] ?? { label: item.source_type, Icon: FileText };
  const Icon = meta.Icon;
  const duration = formatDuration(item.duration_seconds);
  const metaParts = [duration, showTime ? formatTime(item.created_at) : null].filter(Boolean);
  const status = STATUS_META[item.status];
  const question = askQuestionFor(item);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.25 }}
      className="flex flex-col gap-2 py-3.5 border-b border-line last:border-b-0"
    >
      <Link to={`/library/${item.id}`} className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-tint text-accent-ink flex items-center justify-center shrink-0">
          <Icon size={20} />
        </div>
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="flex items-center gap-2 text-text-secondary text-xs">
            <span className="rounded-full bg-tint text-accent-ink px-2 py-0.5 font-medium">{meta.label}</span>
            <span className="truncate">{metaParts.join(" · ")}</span>
          </span>
          <span className="text-text-primary text-[15px] font-medium leading-snug line-clamp-2">
            {itemTitle(item)}
          </span>
          <span className={`flex items-center gap-1.5 text-xs mt-1 ${status.className}`}>
            {item.status === "processing" && <Loader2 size={12} className="animate-spin" />}
            {status.label}
          </span>
          {item.status === "failed" && item.failure_reason && (
            <span className="text-error text-xs line-clamp-2">{item.failure_reason}</span>
          )}
        </div>
      </Link>

      {item.status === "failed" && (
        <button
          type="button"
          onClick={() => onRetry(item)}
          disabled={retrying}
          className="self-start ml-[52px] h-11 px-4 rounded-full border border-line text-text-primary text-sm font-medium flex items-center gap-2 disabled:opacity-50"
        >
          <RotateCw size={14} className={retrying ? "animate-spin" : ""} />
          Retry
        </button>
      )}

      {question && (
        <button
          type="button"
          onClick={() => onAsk(item)}
          className="flex items-center gap-2 pl-[52px] text-left"
        >
          <MessageCircle size={15} className="text-accent-ink shrink-0" />
          <span className="flex-1 text-accent-ink text-[13px] font-medium leading-snug">{question}</span>
        </button>
      )}
    </motion.div>
  );
}

export function Home() {
  const [items, setItems] = useState<SavedItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [insightsFailed, setInsightsFailed] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [popupClosed, setPopupClosed] = useState(false);
  const [roll] = useState(() => !numbersRolled);
  const navigate = useNavigate();
  const { user } = useAuth();
  const firstName =
    user?.name?.trim().split(/\s+/)[0] || user?.username || user?.email.split("@")[0] || "";

  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query.trim(), 300);
  const [searchResults, setSearchResults] = useState<SavedItem[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    api
      .listSavedItems()
      .then(setItems)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load saves"));
    // Stats are a nice-to-have; the dashboard still renders without them.
    api
      .getInsights()
      .then(setInsights)
      .catch(() => setInsightsFailed(true));
  }, []);

  const loaded = items !== null && (insights !== null || insightsFailed);
  useEffect(() => {
    if (loaded) numbersRolled = true;
  }, [loaded]);

  const streak = computeStreak(items ?? []);
  const week = lastSevenDays(items ?? []);
  const firstUse = items?.length === 0;
  // No popup for a zero streak: nothing to celebrate, and no guilt.
  const showPopup = !popupClosed && !!user && streak > 0 && !streakSeenToday(user.id);

  function closePopup() {
    if (user) markStreakSeen(user.id);
    setPopupClosed(true);
  }

  async function retry(item: SavedItem) {
    setRetryingId(item.id);
    setRetryError(null);
    try {
      const updated = await api.retrySavedItem(item.id);
      setItems((current) => current?.map((i) => (i.id === updated.id ? updated : i)) ?? null);
    } catch (err) {
      setRetryError(err instanceof ApiError ? err.message : "Retry failed");
    } finally {
      setRetryingId(null);
    }
  }

  useEffect(() => {
    if (!debouncedQuery) {
      setSearchResults(null);
      setSearchError(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    api
      .searchSavedItems(debouncedQuery)
      .then((results) => {
        if (!cancelled) setSearchResults(results);
      })
      .catch((err) => {
        if (!cancelled) setSearchError(err instanceof ApiError ? err.message : "Search failed");
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery]);

  const isSearchMode = debouncedQuery.length > 0;
  const recent = items?.slice(0, RECENT_FEED_LIMIT) ?? [];
  const groups = groupByDay(recent);

  function askAboutItem(item: SavedItem) {
    const question = askQuestionFor(item);
    if (!question) return;
    navigate("/chat", { state: { prefillQuestion: question } });
  }

  return (
    <div className="max-w-[600px] mx-auto px-6 flex flex-col gap-6">
      {showPopup && <StreakPopup streak={streak} week={week} firstName={firstName} onContinue={closePopup} />}

      <div className="flex items-center justify-between gap-4">
        <h1 className="font-heading text-text-primary text-[28px] leading-tight font-bold min-w-0 break-words">
          {firstName ? `${greeting()}, ${firstName}` : greeting()}
        </h1>
        <ExpandableSearch value={query} onChange={setQuery} placeholder="Search your saves..." />
      </div>

      {!isSearchMode && items === null && !error && (
        <div className="flex flex-col gap-6" role="status" aria-label="Loading">
          <Skeleton className="h-44" />
          <div className="grid grid-cols-3 gap-2">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      )}

      {/* Held until the popup closes so the numbers roll where they can be seen. */}
      {!isSearchMode && items !== null && !showPopup && (
        <StreakCard streak={streak} week={week} roll={roll} />
      )}

      {!isSearchMode && firstUse && (
        <Link to="/save" className="btn-accent h-[52px] rounded-full font-medium flex items-center justify-center">
          Save your first thing
        </Link>
      )}

      {!isSearchMode && items !== null && !firstUse && !showPopup && (
        <>
          {insights ? (
            <StatsRow insights={insights} roll={roll} />
          ) : (
            !insightsFailed && <Skeleton className="h-20" />
          )}
        </>
      )}

      {!isSearchMode && error && <p className="text-error text-sm">{error}</p>}

      {isSearchMode ? (
        <div className="flex flex-col gap-3">
          <h2 className="font-heading text-text-primary text-xl font-bold">Search results</h2>

          {searchError && <p className="text-error text-sm">{searchError}</p>}
          {searching && searchResults === null && <p className="text-text-secondary text-sm">Searching...</p>}
          {!searching && !searchError && (searchResults?.length ?? 0) === 0 && (
            <p className="text-text-secondary text-sm">No results for &ldquo;{debouncedQuery}&rdquo;.</p>
          )}

          <motion.div layout className="flex flex-col gap-3">
            <AnimatePresence mode="popLayout">
              {(searchResults ?? []).map((item) => (
                <SavedItemCard key={item.id} item={item} />
              ))}
            </AnimatePresence>
          </motion.div>
        </div>
      ) : (
        !!items?.length && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-text-primary text-xl font-bold">Recent saves</h2>
            <Link to="/library" className="text-accent-ink text-sm font-medium hover:underline">
              View all
            </Link>
          </div>

          {retryError && <p className="text-error text-sm">{retryError}</p>}

          <motion.div layout variants={listVariants} initial="hidden" animate="show" className="flex flex-col gap-5">
            <AnimatePresence mode="popLayout">
              {groups.map((group) => (
                <div key={group.label} className="flex flex-col gap-2.5">
                  <span className="text-text-secondary text-[11px] font-medium uppercase tracking-widest">
                    {group.label}
                  </span>
                  <div className="flex flex-col">
                    {group.items.map((item) => (
                      <HomeFeedItem
                        key={item.id}
                        item={item}
                        showTime={group.label === "Today"}
                        onAsk={askAboutItem}
                        onRetry={retry}
                        retrying={retryingId === item.id}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </AnimatePresence>
          </motion.div>
        </div>
        )
      )}

      {!isSearchMode && !!items?.length && <ClaudeCard />}
    </div>
  );
}
