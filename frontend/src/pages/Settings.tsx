import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import Cropper, { type Area } from "react-easy-crop";
import { User, LogOut, Lock, KeyRound, Download, Check, Camera, ChevronRight, ArrowLeft, Plug, Palette, Gauge, Shield, Database, LifeBuoy } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/ThemeContext";
import { THEMES } from "../theme/themes";
import * as api from "../api/endpoints";
import { ApiError } from "../api/client";
import { DURATION_ENTER, DURATION_EXIT, EASE_IN, EASE_OUT } from "../lib/motion";
import { getCroppedImageBlob } from "../lib/cropImage";
import type { BillingStatus } from "../api/types";

const SHADOW_CARD = { boxShadow: "var(--shadow-card)" };
const FIELD_LABEL = "text-[11px] font-semibold uppercase tracking-widest text-text-secondary";
const FIELD_INPUT =
  "bg-transparent border border-line rounded-lg px-4 py-3 text-text-primary outline-none focus:ring-2 focus:ring-accent focus:border-accent transition-colors";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Sub-pages live in the ?view= param, so each one has its own URL and Back works.
const VIEWS = {
  appearance: "Appearance",
  usage: "Plan and usage",
  security: "Security",
  data: "Data",
  help: "Help and feedback",
} as const;

type View = keyof typeof VIEWS;

const ROWS = [
  { view: "connectors", label: "Connectors", icon: Plug },
  { view: "appearance", label: "Appearance", icon: Palette },
  { view: "usage", label: "Plan and usage", icon: Gauge },
  { view: "security", label: "Security", icon: Shield },
  { view: "data", label: "Data", icon: Database },
  { view: "help", label: "Help and feedback", icon: LifeBuoy },
] as const;

const FAQS = [
  ["How do I save something?", "Tap Save, then paste a link, write a note, record your voice or add a file."],
  ["Why is an item still processing?", "Videos and long documents take longer. You can leave the app while Pepper reads them."],
  ["Where do chat answers come from?", "From your saves first. If they don't cover it, Pepper searches the web and says so."],
];

async function buildChatExport(): Promise<string | null> {
  const sessions = await api.listChatSessions();
  if (sessions.length === 0) return null;
  const parts = ["# Pepper chats"];
  for (const session of sessions) {
    const { messages } = await api.getChatSession(session.id);
    parts.push(`## ${session.title || "Untitled chat"}`);
    for (const m of messages) {
      parts.push(`**${m.role === "user" ? "You" : "Pepper"}:** ${m.content}`);
      const links = [
        ...(m.sources ?? []).map((source) => `- ${source.title || source.source_type}`),
        ...(m.web_sources ?? []).map((source) => `- ${source.title || source.url}: ${source.url}`),
      ];
      if (links.length > 0) parts.push(["Sources:", ...new Set(links)].join("\n"));
    }
  }
  return parts.join("\n\n");
}

export function Settings() {
  const { themeId, setThemeId } = useTheme();
  const { user, avatarUrl, logout, refreshUser, setAvatar } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const viewParam = searchParams.get("view");
  const view = viewParam && viewParam in VIEWS ? (viewParam as View) : null;
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [changingPassword, setChangingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [changingSubmitting, setChangingSubmitting] = useState(false);

  const newPasswordStrong = /[A-Z]/.test(newPassword) && /[0-9]/.test(newPassword) && newPassword.length >= 8;
  const newPasswordsMatch = newPassword === confirmNewPassword;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImageSrc, setPendingImageSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const [editingProfile, setEditingProfile] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [emailDraft, setEmailDraft] = useState("");
  const [usernameDraft, setUsernameDraft] = useState("");
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [billing, setBilling] = useState<BillingStatus | null>(null);

  useEffect(() => {
    refreshUser().catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load account"));
    api.getBillingStatus().then(setBilling).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    setNotice(null);
  }, [view]);

  async function handleExport() {
    setExporting(true);
    try {
      const text = await buildChatExport();
      if (!text) {
        showNotice("No chats to export yet.");
        return;
      }
      const href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
      const link = document.createElement("a");
      link.href = href;
      link.download = "pepper-chats.md";
      link.click();
      URL.revokeObjectURL(href);
      showNotice("Chat export downloaded.");
    } catch (err) {
      showNotice(err instanceof ApiError ? err.message : "Couldn't export your chat.");
    } finally {
      setExporting(false);
    }
  }

  function showNotice(message: string) {
    setNotice(message);
    setTimeout(() => setNotice(null), 3000);
  }

  function startEditingProfile() {
    if (!user) return;
    setNameDraft(user.name ?? "");
    setEmailDraft(user.email);
    setUsernameDraft(user.username);
    setProfileError(null);
    setEditingProfile(true);
  }

  function cancelEditingProfile() {
    setEditingProfile(false);
    setProfileError(null);
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setProfileError(null);

    const trimmedName = nameDraft.trim();
    const trimmedEmail = emailDraft.trim();

    const trimmedUsername = usernameDraft.trim();

    if (!trimmedName && user.name) {
      setProfileError("Name cannot be blank");
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setProfileError("Enter a valid email address");
      return;
    }

    if (!trimmedUsername) {
      setProfileError("Username cannot be blank");
      return;
    }

    const payload: { name?: string; email?: string; username?: string } = {};
    if (trimmedUsername !== user.username) payload.username = trimmedUsername;
    if (trimmedName !== (user.name ?? "")) payload.name = trimmedName;
    if (trimmedEmail !== user.email) payload.email = trimmedEmail;

    if (Object.keys(payload).length === 0) {
      setEditingProfile(false);
      return;
    }

    setSavingProfile(true);
    try {
      await api.updateMe(payload);
      await refreshUser();
      setEditingProfile(false);
      showNotice("Profile updated.");
    } catch (err) {
      setProfileError(err instanceof ApiError ? err.message : "Failed to update profile");
    } finally {
      setSavingProfile(false);
    }
  }

  function handleConfirmLogout() {
    logout();
    navigate("/login");
  }

  function openChangePassword() {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmNewPassword("");
    setPasswordError(null);
    setChangingPassword(true);
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    if (!newPasswordStrong) {
      setPasswordError("New password must be at least 8 characters with an uppercase letter and a number");
      return;
    }
    if (!newPasswordsMatch) {
      setPasswordError("New passwords do not match");
      return;
    }
    setChangingSubmitting(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setChangingPassword(false);
      showNotice("Password changed successfully.");
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : "Failed to change password");
    } finally {
      setChangingSubmitting(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarError(null);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCroppedAreaPixels(null);
    const reader = new FileReader();
    reader.onload = () => setPendingImageSrc(reader.result as string);
    reader.readAsDataURL(file);
  }

  function closeCropModal() {
    if (savingAvatar) return;
    setPendingImageSrc(null);
    setAvatarError(null);
  }

  async function handleSaveAvatar() {
    if (!pendingImageSrc || !croppedAreaPixels) return;
    setSavingAvatar(true);
    setAvatarError(null);
    try {
      const blob = await getCroppedImageBlob(pendingImageSrc, croppedAreaPixels);
      const updated = await api.uploadAvatar(blob);
      setAvatar(updated, blob);
      setPendingImageSrc(null);
      showNotice("Profile picture updated.");
    } catch (err) {
      setAvatarError(err instanceof ApiError ? err.message : "Failed to save profile picture");
    } finally {
      setSavingAvatar(false);
    }
  }

  const usageShare =
    billing && billing.limit_seconds ? Math.min(100, (billing.total_seconds / billing.limit_seconds) * 100) : null;
  const usageText =
    billing && billing.limit_seconds !== null
      ? `${Math.round(billing.total_seconds / 60)} / ${Math.round(billing.limit_seconds / 60)} min used`
      : "No monthly limit";
  const usageBar = usageShare !== null && (
    <span className="block h-1.5 w-full rounded-full bg-text-secondary/15 overflow-hidden">
      <span
        className={`block h-full rounded-full ${billing?.over_limit ? "bg-error" : "bg-accent"}`}
        style={{ width: `${usageShare}%` }}
      />
    </span>
  );

  return (
    <div className="max-w-lg mx-auto px-5 flex flex-col gap-8">
      <div className="flex items-center gap-2 -mt-2">
        {view && (
          <Link
            to="/settings"
            aria-label="Back to Settings"
            className="w-11 h-11 -ml-3 flex items-center justify-center text-text-secondary"
          >
            <ArrowLeft size={20} />
          </Link>
        )}
        <h2 className="font-heading text-text-primary text-2xl font-bold">{view ? VIEWS[view] : "Settings"}</h2>
      </div>

      {!view && (
        <>
          {error && <p className="text-error text-sm">{error}</p>}
          {!user && !error && <p className="text-text-secondary text-sm">Loading...</p>}

          {user && (
            <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4" style={SHADOW_CARD}>
              <div className="flex items-center gap-4">
        <div className="relative shrink-0">
          <span className="w-20 h-20 rounded-full bg-bg border border-line flex items-center justify-center text-text-secondary overflow-hidden">
            {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <User size={32} />}
          </span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Change profile picture"
            className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-accent text-accent-contrast flex items-center justify-center border-2 border-bg"
          >
            <Camera size={13} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
                <div className="min-w-0 flex-grow">
                  <p className="text-text-primary font-heading text-lg font-semibold truncate">{user.name || user.username}</p>
                  <p className="text-text-secondary text-sm truncate">@{user.username}</p>
                  <p className="text-text-secondary text-sm truncate">{user.email}</p>
                </div>
                {!editingProfile && (
                  <button onClick={startEditingProfile} className="h-11 px-2 text-accent-ink text-sm font-semibold">
                    Edit
                  </button>
                )}
              </div>
        {user && editingProfile && (
          <form onSubmit={handleSaveProfile} className="flex flex-col gap-3 border-t border-line pt-4">
            {profileError && <p className="text-error text-sm">{profileError}</p>}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-name" className={FIELD_LABEL}>
                Name
              </label>
              <input
                id="settings-name"
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className={FIELD_INPUT}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-username" className={FIELD_LABEL}>
                Username
              </label>
              <input
                id="settings-username"
                type="text"
                autoCapitalize="none"
                value={usernameDraft}
                onChange={(e) => setUsernameDraft(e.target.value)}
                className={FIELD_INPUT}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-email" className={FIELD_LABEL}>
                Email address
              </label>
              <input
                id="settings-email"
                type="email"
                value={emailDraft}
                onChange={(e) => setEmailDraft(e.target.value)}
                className={FIELD_INPUT}
              />
            </div>

            <div className="flex gap-3 mt-1">
              <button
                type="button"
                onClick={cancelEditingProfile}
                disabled={savingProfile}
                className="flex-grow h-11 rounded-full bg-transparent text-text-secondary border border-line disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="flex-grow h-11 rounded-full bg-accent text-accent-contrast font-medium disabled:opacity-50"
              >
                {savingProfile ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        )}
            </section>
          )}

          <nav className="flex flex-col rounded-2xl border border-line bg-surface overflow-hidden" style={SHADOW_CARD}>
            {ROWS.map(({ view: target, label, icon: Icon }) => (
              <Link
                key={target}
                to={target === "connectors" ? "/connectors" : `/settings?view=${target}`}
                className="flex items-center gap-3 px-4 py-3.5 min-h-13 border-b border-line last:border-b-0 hover:bg-bg/40 transition-colors"
              >
                <Icon size={18} className="text-text-secondary shrink-0" />
                <span className="flex flex-col gap-1.5 flex-grow min-w-0">
                  <span className="text-text-primary text-sm">{label}</span>
                  {target === "usage" && billing && (
                    <>
                      <span className="text-text-secondary text-xs">{usageText}</span>
                      {usageBar}
                    </>
                  )}
                </span>
                <ChevronRight size={18} className="text-text-secondary shrink-0" />
              </Link>
            ))}
          </nav>
        </>
      )}

      {view === "appearance" && (
        <div className="grid grid-cols-2 gap-3">
          {THEMES.map((t) => {
            const selected = themeId === t.id;
            return (
              <motion.button
                key={t.id}
                whileTap={{ scale: 0.96 }}
                onClick={() => setThemeId(t.id)}
                className={`flex flex-col items-center gap-2 p-4 rounded-xl border transition-colors ${
                  selected ? "border-accent bg-tint" : "border-line bg-surface"
                }`}
              >
                <span
                  className="w-11 h-11 rounded-full flex items-center justify-center"
                  style={{ background: t.colors.accent }}
                >
                  {selected && <Check size={18} color={t.colors.accentContrast} strokeWidth={3} />}
                </span>
                <span className={`text-sm ${selected ? "text-accent" : "text-text-secondary"}`}>{t.name}</span>
              </motion.button>
            );
          })}
        </div>
      )}

      {view === "usage" && (
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4" style={SHADOW_CARD}>
          {user && <p className="text-text-primary font-heading text-lg font-semibold capitalize">{user.plan} plan</p>}
          <p className="text-text-secondary text-sm">{billing ? usageText : "Usage isn't available right now."}</p>
          {usageBar}
          {billing?.over_limit && (
            <p className="text-error text-xs">You've reached the free plan limit. Upgrade to keep saving new content.</p>
          )}
        </section>
      )}

      {view === "security" && (
        <div className="flex flex-col rounded-2xl border border-line bg-surface overflow-hidden" style={SHADOW_CARD}>
          <button
            onClick={openChangePassword}
            className="flex items-center gap-3 px-4 py-3.5 min-h-13 border-b border-line text-left hover:bg-bg/40 transition-colors"
          >
            <KeyRound size={18} className="text-text-secondary shrink-0" />
            <span className="text-text-primary text-sm flex-grow">Change password</span>
            <ChevronRight size={18} className="text-text-secondary shrink-0" />
          </button>
          <div className="flex items-center gap-3 px-4 py-3.5 min-h-13">
            <Lock size={18} className="text-text-secondary shrink-0" />
            <span className="text-text-primary text-sm flex-grow">Two-factor authentication</span>
            <span className="text-text-secondary text-xs">Coming soon</span>
          </div>
        </div>
      )}

      {view === "data" && (
        <button
          onClick={handleExport}
          disabled={exporting}
          className="flex items-center gap-3 min-h-13 bg-surface border border-line rounded-2xl px-4 py-3.5 text-left hover:bg-bg/40 transition-colors disabled:opacity-50"
        >
          <Download size={18} className="text-text-secondary shrink-0" />
          <span className="text-text-primary text-sm flex-grow">{exporting ? "Exporting..." : "Export your chat"}</span>
          <span className="text-text-secondary text-xs">Markdown</span>
        </button>
      )}

      {view === "help" && (
        <div className="flex flex-col rounded-2xl border border-line bg-surface overflow-hidden" style={SHADOW_CARD}>
          {FAQS.map(([question, answer]) => (
            <details key={question} className="border-b border-line px-4 py-3.5">
              <summary className="cursor-pointer text-text-primary text-sm">{question}</summary>
              <p className="text-text-secondary text-sm mt-2">{answer}</p>
            </details>
          ))}
          <div className="flex justify-between px-4 py-3.5 text-sm">
            <span className="text-text-primary">Send feedback</span>
            <span className="text-text-secondary">Coming soon</span>
          </div>
        </div>
      )}

      <AnimatePresence>
        {notice && (
          <motion.p
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="text-text-secondary text-sm text-center -mt-6"
          >
            {notice}
          </motion.p>
        )}
      </AnimatePresence>

      {!view && (
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={() => setConfirmingLogout(true)}
          className="flex items-center justify-center gap-2 h-13 rounded-full border border-error/40 text-error font-medium"
        >
          <LogOut size={18} />
          Sign out
        </motion.button>
      )}

      <AnimatePresence>
        {confirmingLogout && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: DURATION_ENTER, ease: EASE_OUT } }}
            exit={{ opacity: 0, transition: { duration: DURATION_EXIT, ease: EASE_IN } }}
            className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center px-4"
            onClick={() => setConfirmingLogout(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1, transition: { duration: DURATION_ENTER, ease: EASE_OUT } }}
              exit={{ opacity: 0, scale: 0.95, transition: { duration: DURATION_EXIT, ease: EASE_IN } }}
              onClick={(e) => e.stopPropagation()}
              className="glass-card rounded-2xl p-6 w-full max-w-xs flex flex-col gap-4 text-center"
            >
              <p className="text-text-primary font-medium">Sign out of Pepper?</p>
              <div className="flex gap-3">
                <button
                  onClick={() => setConfirmingLogout(false)}
                  className="flex-grow h-11 rounded-full bg-surface text-text-secondary border border-text-secondary/20"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmLogout}
                  className="flex-grow h-11 rounded-full bg-error text-white font-medium"
                >
                  Sign out
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {changingPassword && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: DURATION_ENTER, ease: EASE_OUT } }}
            exit={{ opacity: 0, transition: { duration: DURATION_EXIT, ease: EASE_IN } }}
            className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center px-4"
            onClick={() => setChangingPassword(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1, transition: { duration: DURATION_ENTER, ease: EASE_OUT } }}
              exit={{ opacity: 0, scale: 0.95, transition: { duration: DURATION_EXIT, ease: EASE_IN } }}
              onClick={(e) => e.stopPropagation()}
              className="glass-card rounded-2xl p-6 w-full max-w-xs flex flex-col gap-4"
            >
              <p className="text-text-primary font-medium text-center">Change Password</p>
              <form onSubmit={handleChangePassword} className="flex flex-col gap-3">
                {passwordError && <p className="text-error text-sm">{passwordError}</p>}

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="current-password" className={FIELD_LABEL}>
                    Current password
                  </label>
                  <input
                    id="current-password"
                    type="password"
                    required
                    autoFocus
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className={FIELD_INPUT}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="new-password" className={FIELD_LABEL}>
                    New password
                  </label>
                  <input
                    id="new-password"
                    type="password"
                    required
                    minLength={8}
                    placeholder="Min 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className={FIELD_INPUT}
                  />
                  {newPassword.length > 0 && !newPasswordStrong && (
                    <p className="text-error text-xs">Must include an uppercase letter and a number</p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="confirm-new-password" className={FIELD_LABEL}>
                    Repeat new password
                  </label>
                  <input
                    id="confirm-new-password"
                    type="password"
                    required
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    className={FIELD_INPUT}
                  />
                  {confirmNewPassword.length > 0 && !newPasswordsMatch && (
                    <p className="text-error text-xs">Passwords do not match</p>
                  )}
                </div>

                <div className="flex gap-3 mt-1">
                  <button
                    type="button"
                    onClick={() => setChangingPassword(false)}
                    className="flex-grow h-11 rounded-full bg-surface text-text-secondary border border-text-secondary/20"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={changingSubmitting}
                    className="flex-grow h-11 rounded-full bg-accent text-accent-contrast font-medium disabled:opacity-50"
                  >
                    {changingSubmitting ? "Saving..." : "Save"}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pendingImageSrc && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: DURATION_ENTER, ease: EASE_OUT } }}
            exit={{ opacity: 0, transition: { duration: DURATION_EXIT, ease: EASE_IN } }}
            className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center px-4"
            onClick={closeCropModal}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1, transition: { duration: DURATION_ENTER, ease: EASE_OUT } }}
              exit={{ opacity: 0, scale: 0.95, transition: { duration: DURATION_EXIT, ease: EASE_IN } }}
              onClick={(e) => e.stopPropagation()}
              className="glass-card rounded-2xl p-6 w-full max-w-sm flex flex-col gap-4"
            >
              <p className="text-text-primary font-medium text-center">Position your photo</p>
              <div className="relative w-full h-72 rounded-xl overflow-hidden bg-black/20">
                <Cropper
                  image={pendingImageSrc}
                  crop={crop}
                  zoom={zoom}
                  aspect={1}
                  cropShape="round"
                  showGrid={false}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={(_, pixels) => setCroppedAreaPixels(pixels)}
                />
              </div>
              <input
                type="range"
                min={1}
                max={3}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                aria-label="Zoom"
                className="w-full accent-accent"
              />
              {avatarError && <p className="text-error text-sm text-center">{avatarError}</p>}
              <div className="flex gap-3">
                <button
                  onClick={closeCropModal}
                  disabled={savingAvatar}
                  className="flex-grow h-11 rounded-full bg-surface text-text-secondary border border-text-secondary/20 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveAvatar}
                  disabled={savingAvatar || !croppedAreaPixels}
                  className="flex-grow h-11 rounded-full bg-accent text-accent-contrast font-medium disabled:opacity-50"
                >
                  {savingAvatar ? "Saving..." : "Save"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
