import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Camera, ChevronDown, ClipboardPaste, FileText, Mic, PenLine, X } from "lucide-react";
import { ApiError } from "../api/client";
import { listSavedItems, retrySavedItem } from "../api/endpoints";
import type { SavedItem } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import {
  applyHeldTitles,
  extractUrl,
  flushQueue,
  holdTitle,
  readQueue,
  sendJob,
  writeQueue,
  type QueuedJob,
  type SaveJob,
} from "../components/save/api";
import { NoteEditor } from "../components/save/NoteEditor";
import { RecentSaves } from "../components/save/RecentSaves";
import { StatusCard } from "../components/save/StatusCard";
import { VoiceSheet } from "../components/save/VoiceSheet";

const TOAST_MS = 3000;
const POLL_MS = 3000;

export function Save() {
  const { user } = useAuth();
  const userId = user?.id;
  const reducedMotion = useReducedMotion();

  const [link, setLink] = useState("");
  const [title, setTitle] = useState("");
  const [showTitle, setShowTitle] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [note, setNote] = useState({ title: "", content: "" });
  const [open, setOpen] = useState<"note" | "voice" | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [failed, setFailed] = useState<{ job: SaveJob; message: string } | null>(null);
  const [watchId, setWatchId] = useState<string | null>(null);
  const [items, setItems] = useState<SavedItem[]>([]);
  const [queue, setQueue] = useState<QueuedJob[]>([]);
  const [online, setOnline] = useState(() => navigator.onLine);

  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  const showToast = useCallback((text: string) => setToast({ id: Date.now(), text }), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const refresh = useCallback(async () => {
    try {
      const next = await listSavedItems();
      setItems(userId && (await applyHeldTitles(userId, next)) ? await listSavedItems() : next);
    } catch {
      // keep what is on screen
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const reading = items.some((i) => i.status === "pending" || i.status === "processing");
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [reading, refresh]);

  useEffect(() => {
    async function sync() {
      setOnline(navigator.onLine);
      if (!userId) return;
      setQueue(readQueue(userId));
      const sent = await flushQueue(userId);
      setQueue(readQueue(userId));
      if (sent) {
        showToast(sent === 1 ? "Queued save sent." : `${sent} queued saves sent.`);
        void refresh();
      }
    }
    void sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, [userId, refresh, showToast]);

  useEffect(() => {
    if (!file?.type.startsWith("image/")) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const watched = items.find((i) => i.id === watchId);
  useEffect(() => {
    if (watched?.status !== "ready") return;
    setWatchId(null);
    showToast("Saved.");
  }, [watched?.status, showToast]);

  function clearInputs(job: SaveJob) {
    if (job.kind === "link") setLink("");
    if (job.kind === "file") setFile(null);
    if (job.kind === "note") setNote({ title: "", content: "" });
    else {
      setTitle("");
      setShowTitle(false);
    }
  }

  /** Returns an error message, or null when the save was accepted or queued. */
  async function save(job: SaveJob): Promise<string | null> {
    const offlineQueue = () => {
      if (!userId || (job.kind !== "link" && job.kind !== "note")) return false;
      const next = [...readQueue(userId), { ...job, id: crypto.randomUUID() }];
      writeQueue(userId, next);
      setQueue(next);
      clearInputs(job);
      showToast("You're offline. It's queued.");
      return true;
    };
    const offlineMessage = "You're offline. Retry when you're back.";

    setFailed(null);
    if (!navigator.onLine) return offlineQueue() ? null : offlineMessage;

    setSaving(true);
    try {
      const { item, duplicate } = await sendJob(job);
      clearInputs(job);
      if (duplicate) {
        showToast("Already in your library.");
      } else {
        if (userId && job.title && job.kind !== "note") holdTitle(userId, item.id, job.title);
        if (item.status === "ready") showToast("Saved.");
        else setWatchId(item.id);
      }
      void refresh();
      return null;
    } catch (err) {
      if (!navigator.onLine) return offlineQueue() ? null : offlineMessage;
      return err instanceof ApiError ? err.message : "Couldn't reach Pepper. Check your connection.";
    } finally {
      setSaving(false);
    }
  }

  async function saveFromPage(job: SaveJob) {
    const message = await save(job);
    if (message) setFailed({ job, message });
  }

  async function saveFromSheet(job: SaveJob) {
    setSheetError(null);
    const message = await save(job);
    if (message) setSheetError(message);
    else setOpen(null);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (file) return void saveFromPage({ kind: "file", blob: file, name: file.name, title: title.trim() });
    const url = extractUrl(link);
    if (!url) return setFieldError("That doesn't look like a link. For plain text, use Note.");
    void saveFromPage({ kind: "link", url, title: title.trim() });
  }

  async function retryItem(id: string) {
    try {
      await retrySavedItem(id);
      setWatchId(id);
      await refresh();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Couldn't retry. Check your connection.");
    }
  }

  async function paste() {
    setFieldError(null);
    try {
      setLink((await navigator.clipboard.readText()).trim());
    } catch {
      setFieldError("Your browser blocked pasting. Long-press the field and paste.");
    }
  }

  function pickFile(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (picked) setFile(picked);
  }

  function openSheet(which: "note" | "voice") {
    setSheetError(null);
    setOpen(which);
  }

  const tiles = [
    { label: "Note", Icon: PenLine, tap: () => openSheet("note") },
    { label: "Voice", Icon: Mic, tap: () => openSheet("voice") },
    { label: "File", Icon: FileText, tap: () => fileInput.current?.click() },
    { label: "Camera", Icon: Camera, tap: () => cameraInput.current?.click() },
  ];
  const busy = saving || watched?.status === "pending" || watched?.status === "processing";

  return (
    <div className="max-w-[600px] mx-auto px-5 flex flex-col gap-4">
      <h1 className="font-heading text-text-primary text-[28px] leading-tight font-bold">Save something</h1>

      {!online && (
        <p role="status" className="text-text-secondary text-sm">
          You're offline. Links and notes will wait here and send when you're back.
        </p>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <div className="relative">
            <input
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setFieldError(null);
              }}
              inputMode="url"
              enterKeyHint="send"
              aria-label="Link to save"
              placeholder="Paste a link: reel, YouTube, article"
              className="w-full h-16 bg-surface border border-line rounded-[14px] pl-4 pr-24 text-text-primary placeholder:text-text-secondary placeholder:text-sm outline-none focus:ring-2 focus:ring-accent"
            />
            <button
              type="button"
              onClick={link ? () => setLink("") : paste}
              className="absolute right-2 top-1/2 -translate-y-1/2 h-11 px-3 rounded-full bg-tint text-accent-ink text-sm font-medium flex items-center gap-1.5"
            >
              {link ? <X size={16} /> : <ClipboardPaste size={16} />}
              {link ? "Clear" : "Paste"}
            </button>
            {busy && (
              <svg aria-hidden className="absolute inset-0 w-full h-full pointer-events-none overflow-visible">
                <motion.rect
                  width="100%"
                  height="100%"
                  rx="14"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                  pathLength={100}
                  strokeDasharray={reducedMotion ? undefined : "25 75"}
                  animate={reducedMotion ? undefined : { strokeDashoffset: [0, -100] }}
                  transition={{ duration: 1.4, ease: "linear", repeat: Infinity }}
                />
              </svg>
            )}
          </div>
          {fieldError && <p role="alert" className="text-error text-sm">{fieldError}</p>}
        </div>

        <div className="grid grid-cols-4 gap-2">
          {tiles.map(({ label, Icon, tap }) => (
            <motion.button
              key={label}
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={tap}
              disabled={saving}
              className="glass-card rounded-2xl h-20 flex flex-col items-center justify-center gap-2 disabled:opacity-50"
            >
              <Icon size={22} strokeWidth={1.75} className="text-accent-ink" />
              <span className="text-text-primary text-xs font-medium">{label}</span>
            </motion.button>
          ))}
        </div>
        <input ref={fileInput} type="file" accept="image/*,.pdf,.doc,.docx,.txt" className="hidden" onChange={pickFile} />
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={pickFile} />

        {file && (
          <div className="glass-card rounded-2xl p-3 flex items-center gap-3">
            {preview ? (
              <img src={preview} alt="" className="w-14 h-14 rounded-xl object-cover" />
            ) : (
              <span className="w-14 h-14 rounded-xl bg-tint text-accent-ink flex items-center justify-center">
                <FileText size={22} />
              </span>
            )}
            <span className="flex-1 min-w-0 text-text-primary text-sm font-medium truncate">{file.name}</span>
            <button type="button" onClick={() => setFile(null)} aria-label="Remove file" className="w-11 h-11 shrink-0 flex items-center justify-center text-text-secondary">
              <X size={18} />
            </button>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setShowTitle((v) => !v)}
            aria-expanded={showTitle}
            className="self-start h-11 flex items-center gap-1.5 text-text-secondary text-sm"
          >
            Add a title
            <ChevronDown size={16} className={showTitle ? "rotate-180" : ""} />
          </button>
          {showTitle && (
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Title"
              placeholder="Title"
              className="h-[52px] bg-surface border border-line rounded-[14px] px-4 text-text-primary outline-none focus:ring-2 focus:ring-accent"
            />
          )}
        </div>

        <button type="submit" disabled={saving || (!file && !link.trim())} className="btn-accent h-[52px] rounded-full font-medium disabled:opacity-50">
          {saving ? "Saving..." : "Save"}
        </button>
      </form>

      {queue.length > 0 && (
        <section className="flex flex-col">
          <h2 className="font-heading text-text-primary text-lg font-semibold">Waiting to send</h2>
          <ul className="flex flex-col divide-y divide-line">
            {queue.map((job) => (
              <li key={job.id} className="flex items-center gap-3">
                <span className="flex-1 min-w-0 py-3 text-text-primary text-sm truncate">
                  {job.kind === "link" ? job.url : job.title || job.content}
                </span>
                <button
                  onClick={() => {
                    if (!userId) return;
                    const next = readQueue(userId).filter((q) => q.id !== job.id);
                    writeQueue(userId, next);
                    setQueue(next);
                  }}
                  aria-label="Remove from queue"
                  className="w-11 h-11 shrink-0 flex items-center justify-center text-text-secondary"
                >
                  <X size={18} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <RecentSaves items={items.slice(0, 5)} onRetry={retryItem} />

      <div className="fixed left-0 right-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-40 px-5 pointer-events-none">
        <div className="max-w-[560px] mx-auto flex flex-col gap-2">
          <AnimatePresence>
            {toast && (
              <motion.p
                key={toast.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                role="status"
                className="glass-card self-center rounded-full px-5 py-3 text-text-primary text-sm font-medium"
              >
                {toast.text}
              </motion.p>
            )}
            {failed ? (
              <StatusCard
                key="failed"
                state="failed"
                message={failed.message}
                onRetry={() => void saveFromPage(failed.job)}
                onDismiss={() => setFailed(null)}
              />
            ) : watched?.status === "failed" ? (
              <StatusCard
                key="item-failed"
                state="failed"
                message={watched.failure_reason ?? undefined}
                onRetry={() => void retryItem(watched.id)}
                onDismiss={() => setWatchId(null)}
              />
            ) : (
              busy && <StatusCard key="reading" state="reading" />
            )}
          </AnimatePresence>
        </div>
      </div>

      <AnimatePresence>
        {open === "note" && (
          <NoteEditor
            title={note.title}
            content={note.content}
            onTitle={(value) => setNote((n) => ({ ...n, title: value }))}
            onContent={(value) => setNote((n) => ({ ...n, content: value }))}
            onSave={() => {
              if (note.content.trim()) void saveFromSheet({ kind: "note", content: note.content, title: note.title.trim() });
            }}
            onClose={() => setOpen(null)}
            saving={saving}
            error={sheetError}
          />
        )}
        {open === "voice" && (
          <VoiceSheet
            onClose={() => setOpen(null)}
            onSave={(blob, name) => void saveFromSheet({ kind: "voice", blob, name, title: title.trim() })}
            saving={saving}
            error={sheetError}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
