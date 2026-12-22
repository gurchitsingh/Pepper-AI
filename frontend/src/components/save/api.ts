import { ApiError, getToken } from "../../api/client";
import { createNote, updateSavedItem, uploadSavedItem } from "../../api/endpoints";
import type { SavedItem } from "../../api/types";

export type SaveJob =
  | { kind: "link"; url: string; title: string }
  | { kind: "note"; content: string; title: string }
  | { kind: "file"; blob: Blob; name: string; title: string }
  | { kind: "voice"; blob: Blob; name: string; title: string };

export interface SaveResult {
  item: SavedItem;
  duplicate: boolean;
}

function sourceTypeFor(url: string): string {
  if (/(?:youtube\.com|youtu\.be)/i.test(url)) return "youtube";
  if (/instagram\.com/i.test(url)) return "instagram";
  if (/tiktok\.com/i.test(url)) return "tiktok";
  if (/(?:facebook\.com|fb\.watch)/i.test(url)) return "facebook";
  return "article";
}

// apiFetch drops the status code, and 200 (instead of 201) is the only way the
// server says "you already saved this link".
async function createLink(url: string): Promise<SaveResult> {
  const res = await fetch(`${import.meta.env.VITE_API_URL}/saved-items`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: JSON.stringify({ source_type: sourceTypeFor(url), source_url: url }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, typeof body?.detail === "string" ? body.detail : res.statusText);
  }
  return { item: await res.json(), duplicate: res.status === 200 };
}

export async function sendJob(job: SaveJob): Promise<SaveResult> {
  if (job.kind === "link") return createLink(job.url);
  if (job.kind === "note") return { item: await createNote(job.content, job.title), duplicate: false };
  const item = await uploadSavedItem(job.kind === "voice" ? "voice_note" : "document", job.blob, job.name);
  return { item, duplicate: false };
}

/** First web address in pasted text (share sheets often wrap it in a sentence). */
export function extractUrl(text: string): string | null {
  const trimmed = text.trim();
  const match = trimmed.match(/https?:\/\/\S+/i);
  if (match) return match[0].replace(/[.,;:!?)\]"']+$/, "");
  if (/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
}

/* Offline queue: links and notes only, since files don't fit in localStorage.
   Keyed by user so one account never sends another's saves. */
export type QueuedJob = Extract<SaveJob, { kind: "link" | "note" }> & { id: string };

const queueKey = (userId: string) => `pepper_save_queue_${userId}`;

export const readQueue = (userId: string) => read<QueuedJob[]>(queueKey(userId), []);

export function writeQueue(userId: string, queue: QueuedJob[]) {
  localStorage.setItem(queueKey(userId), JSON.stringify(queue));
}

let flushing = false;

/** Sends what it can. Anything that fails stays queued. Returns how many were sent. */
export async function flushQueue(userId: string): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const job of readQueue(userId)) {
      if (!navigator.onLine) break;
      try {
        const { item } = await sendJob(job);
        if (job.kind === "link" && job.title) holdTitle(userId, item.id, job.title);
        writeQueue(userId, readQueue(userId).filter((q) => q.id !== job.id));
        sent += 1;
      } catch {
        // stays queued; the page lists it with a remove button
      }
    }
  } finally {
    flushing = false;
  }
  return sent;
}

/* Ingestion overwrites the title when an item turns ready, so a title typed by
   the user is held here and applied after that. */
const titleKey = (userId: string) => `pepper_save_titles_${userId}`;

export function holdTitle(userId: string, itemId: string, title: string) {
  const held = read<Record<string, string>>(titleKey(userId), {});
  localStorage.setItem(titleKey(userId), JSON.stringify({ ...held, [itemId]: title }));
}

export async function applyHeldTitles(userId: string, items: SavedItem[]): Promise<boolean> {
  let changed = false;
  for (const item of items) {
    const held = read<Record<string, string>>(titleKey(userId), {});
    const title = held[item.id];
    if (!title || item.status !== "ready") continue;
    try {
      await updateSavedItem(item.id, { title });
      delete held[item.id];
      localStorage.setItem(titleKey(userId), JSON.stringify(held));
      changed = true;
    } catch {
      // try again on the next refresh
    }
  }
  return changed;
}
