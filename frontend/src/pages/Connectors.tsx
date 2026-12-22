import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { ArrowLeft, BookOpen, Check, Copy, FilePlus, Loader2, Search } from "lucide-react";
import { Sheet } from "../components/Sheet";
import * as api from "../api/connectors";
import { ApiError } from "../api/client";
import { relativeTime } from "../lib/format";

const EYEBROW = "text-accent-ink text-[11px] font-semibold uppercase tracking-widest";
const CARD = "flex flex-col rounded-2xl border border-line bg-surface";
const SHADOW_CARD = { boxShadow: "var(--shadow-card)" };
const PRIMARY = "h-13 w-full rounded-full btn-accent font-medium disabled:opacity-50";
const SECONDARY = "h-11 rounded-full border border-line text-text-secondary disabled:opacity-50";

const POLL_MS = 4000;
const WAIT_LIMIT_MS = 90_000;

const APPS = [
  {
    id: "claude",
    name: "Claude",
    steps: [
      "In Claude, open Settings, then Connectors.",
      "Choose Add custom connector and paste your link.",
      "Start a chat and ask: \"Search my Pepper saves.\"",
    ],
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    steps: [
      "In ChatGPT, open Settings, then Apps & Connectors, and turn on Developer mode.",
      "Create a connector and paste your link.",
      "Start a chat and ask: \"Search my Pepper saves.\"",
    ],
  },
];

const ABILITIES = [
  { icon: Search, label: "Search your saves" },
  { icon: BookOpen, label: "Open an item" },
  { icon: FilePlus, label: "Save a note or link" },
];

const IMPORTS = ["Instagram", "WhatsApp", "Notion"];

function message(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

export default function Connectors() {
  const [status, setStatus] = useState<api.ConnectorStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [appId, setAppId] = useState<string | null>(null);
  // Only the server's hash survives a reload, so the link lives here until then.
  const [url, setUrl] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [waiting, setWaiting] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);

  const used = Boolean(status?.connected && status.last_used);
  const app = APPS.find((a) => a.id === appId);

  function loadStatus() {
    setLoadError(null);
    api
      .getConnectorStatus()
      .then(setStatus)
      .catch((err) => setLoadError(message(err, "Couldn't check your connection.")));
  }

  useEffect(loadStatus, []);

  // Poll until the other app makes its first request, or give up after a while.
  useEffect(() => {
    if (!waiting) return;
    let cancelled = false;
    const startedAt = Date.now();
    const timer = setInterval(async () => {
      try {
        const next = await api.getConnectorStatus();
        if (cancelled) return;
        setStatus(next);
        if (next.connected && next.last_used) {
          setWaiting(false);
          return;
        }
      } catch {
        // A dropped poll is fine; the time limit below covers a real outage.
      }
      if (!cancelled && Date.now() - startedAt >= WAIT_LIMIT_MS) {
        setWaiting(false);
        setTimedOut(true);
      }
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [waiting]);

  async function createLink() {
    setCreating(true);
    setCreateError(null);
    try {
      const token = await api.createMcpToken();
      setUrl(token.url);
      setCopyState("idle");
      setStatus({ connected: true, last_used: null });
    } catch (err) {
      setCreateError(message(err, "Couldn't create your link."));
    } finally {
      setCreating(false);
    }
  }

  function openSheet(id: string) {
    setAppId(id);
    setCreateError(null);
    setCopyState("idle");
    // A new link replaces the old one, so never do that without asking.
    if (!url && !status?.connected && !creating) createLink();
  }

  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  function startWaiting() {
    setAppId(null);
    setTimedOut(false);
    setWaiting(true);
  }

  async function disconnect() {
    setDisconnecting(true);
    setDisconnectError(null);
    try {
      await api.revokeMcpToken();
      setStatus({ connected: false, last_used: null });
      setUrl(null);
      setWaiting(false);
      setTimedOut(false);
      setConfirming(false);
    } catch (err) {
      setDisconnectError(message(err, "Couldn't disconnect. Your link still works."));
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto px-5 flex flex-col gap-8">
      <div className="flex items-center gap-2 -mt-2">
        <Link
          to="/settings"
          aria-label="Back to Settings"
          className="w-11 h-11 -ml-3 flex items-center justify-center text-text-secondary"
        >
          <ArrowLeft size={20} />
        </Link>
        <h2 className="font-heading text-text-primary text-2xl font-bold">Connectors</h2>
      </div>

      <section className="flex flex-col gap-3">
        <h3 className={EYEBROW}>Use Pepper in other AI apps</h3>

        <div className={`${CARD} gap-3 p-4`} style={SHADOW_CARD} aria-live="polite">
          {loadError ? (
            <>
              <p className="text-error text-sm">{loadError}</p>
              <button onClick={loadStatus} className={SECONDARY}>
                Try again
              </button>
            </>
          ) : !status ? (
            <p className="text-text-secondary text-sm">Checking your connection...</p>
          ) : used ? (
            <>
              <p className="flex items-center gap-2 text-success font-medium">
                <Check size={18} />
                Connected
              </p>
              <p className="text-text-secondary text-sm">Last used {relativeTime(status.last_used!).toLowerCase()}</p>
            </>
          ) : waiting ? (
            <>
              <p className="flex items-center gap-2 text-text-primary font-medium">
                <Loader2 size={18} className="animate-spin motion-reduce:animate-none text-accent" />
                Waiting for the first request
              </p>
              <p className="text-text-secondary text-sm">Ask your AI app to search your Pepper saves.</p>
            </>
          ) : timedOut ? (
            <>
              <p className="text-error font-medium">Nothing came through yet</p>
              <p className="text-text-secondary text-sm">
                Check the link was pasted in full, then ask the app to search your saves.
              </p>
              <button onClick={startWaiting} className={SECONDARY}>
                Check again
              </button>
            </>
          ) : status.connected ? (
            <>
              <p className="text-text-primary font-medium">Link created, not used yet</p>
              <button onClick={startWaiting} className={SECONDARY}>
                Check connection
              </button>
            </>
          ) : (
            <p className="text-text-secondary text-sm">Not connected. Pick an app below.</p>
          )}
          {status?.connected && (
            <button
              onClick={() => {
                setDisconnectError(null);
                setConfirming(true);
              }}
              className="h-11 rounded-full border border-error/40 text-error font-medium"
            >
              Disconnect
            </button>
          )}
        </div>

        {APPS.map((a) => (
          <div key={a.id} className={`${CARD} flex-row items-center justify-between gap-3 p-4`} style={SHADOW_CARD}>
            <span className="font-heading text-text-primary text-lg font-semibold">{a.name}</span>
            <button
              onClick={() => openSheet(a.id)}
              disabled={!status}
              className="h-11 px-6 rounded-full btn-accent font-medium disabled:opacity-50"
            >
              {used ? "Setup steps" : "Connect"}
            </button>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h3 className={EYEBROW}>What they can do</h3>
        <ul className={`${CARD} gap-4 p-4`}>
          {ABILITIES.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-3 text-text-primary text-sm">
              <Icon size={18} className="text-accent shrink-0" />
              {label}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className={EYEBROW}>Bring content in</h3>
        <ul className={CARD}>
          {IMPORTS.map((name) => (
            <li key={name} className="flex justify-between px-4 py-3.5 border-b border-line last:border-b-0 text-sm">
              <span className="text-text-primary">{name}</span>
              <span className="text-text-secondary">Coming soon</span>
            </li>
          ))}
        </ul>
      </section>

      <AnimatePresence>
        {app && (
          <Sheet title={`Connect ${app.name}`} onClose={() => setAppId(null)}>
            {createError && <p className="text-error text-sm">{createError}</p>}
            {creating ? (
              <p className="text-text-secondary text-sm">Creating your link...</p>
            ) : url ? (
              <>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={url}
                    aria-label="Your Pepper link"
                    onFocus={(e) => e.target.select()}
                    className="h-13 min-w-0 flex-grow rounded-[14px] border border-line bg-bg px-3 text-text-primary text-sm outline-none focus:ring-2 focus:ring-accent"
                  />
                  <button
                    onClick={copyLink}
                    aria-label="Copy link"
                    className="w-13 h-13 shrink-0 flex items-center justify-center rounded-full border border-line text-text-primary"
                  >
                    {copyState === "copied" ? <Check size={18} className="text-success" /> : <Copy size={18} />}
                  </button>
                </div>
                <p className="text-text-secondary text-xs" aria-live="polite">
                  {copyState === "copied"
                    ? "Copied."
                    : copyState === "failed"
                      ? "Couldn't copy. Select the link and copy it yourself."
                      : "Keep it private: anyone with this link can read and add to your saves."}
                </p>
              </>
            ) : (
              <>
                {status?.connected && (
                  <p className="text-text-secondary text-sm">
                    You already have a link, and it can't be shown again. A new one stops the old one in every app.
                  </p>
                )}
                <button onClick={createLink} className={PRIMARY}>
                  {status?.connected ? "Create a new link" : "Try again"}
                </button>
              </>
            )}
            <ol className="flex flex-col gap-3">
              {app.steps.map((step, i) => (
                <li key={step} className="flex gap-3 text-sm text-text-primary">
                  <span className="w-6 h-6 shrink-0 rounded-full bg-tint text-accent-ink font-heading font-semibold flex items-center justify-center">
                    {i + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
            {url && !creating && (
              <button onClick={startWaiting} className={PRIMARY}>
                I've added it
              </button>
            )}
          </Sheet>
        )}
        {confirming && (
          <Sheet title="Disconnect?" onClose={() => !disconnecting && setConfirming(false)}>
            <p className="text-text-secondary text-sm">
              Your link stops working. Claude, ChatGPT and any other app using it lose access to your saves.
            </p>
            {disconnectError && <p className="text-error text-sm">{disconnectError}</p>}
            <button
              onClick={disconnect}
              disabled={disconnecting}
              className="h-13 rounded-full bg-error text-white font-medium disabled:opacity-50"
            >
              {disconnecting ? "Disconnecting..." : "Disconnect"}
            </button>
            <button onClick={() => setConfirming(false)} disabled={disconnecting} className={SECONDARY}>
              Cancel
            </button>
          </Sheet>
        )}
      </AnimatePresence>
    </div>
  );
}
