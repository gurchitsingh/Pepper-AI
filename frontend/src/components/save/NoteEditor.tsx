import { motion } from "framer-motion";
import { X } from "lucide-react";

interface NoteEditorProps {
  title: string;
  content: string;
  onTitle: (value: string) => void;
  onContent: (value: string) => void;
  onSave: () => void;
  onClose: () => void;
  saving: boolean;
  error: string | null;
}

export function NoteEditor({ title, content, onTitle, onContent, onSave, onClose, saving, error }: NoteEditorProps) {
  return (
    <motion.form
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="New note"
      className="fixed inset-0 z-[60] bg-bg flex justify-center"
    >
      <div className="w-full max-w-[600px] flex flex-col gap-3 px-5 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-text-primary text-xl font-bold">New note</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 -mr-3 flex items-center justify-center text-text-secondary">
            <X size={22} />
          </button>
        </div>
        <input
          value={title}
          onChange={(e) => onTitle(e.target.value)}
          placeholder="Title (optional)"
          aria-label="Note title"
          className="h-[52px] shrink-0 bg-surface border border-line rounded-[14px] px-4 text-text-primary outline-none focus:ring-2 focus:ring-accent"
        />
        <textarea
          autoFocus
          value={content}
          onChange={(e) => onContent(e.target.value)}
          placeholder="Write it down before it's gone..."
          aria-label="Note"
          className="flex-1 min-h-0 bg-surface border border-line rounded-[14px] px-4 py-3 text-text-primary outline-none focus:ring-2 focus:ring-accent resize-none"
        />
        {error && <p role="alert" className="text-error text-sm">{error}</p>}
        <button type="submit" disabled={saving || !content.trim()} className="btn-accent h-[52px] shrink-0 rounded-full font-medium disabled:opacity-50">
          {saving ? "Saving..." : error ? "Retry" : "Save note"}
        </button>
      </div>
    </motion.form>
  );
}
