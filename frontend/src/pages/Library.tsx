import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Folder as FolderIcon, RefreshCw, Search, X } from "lucide-react";
import * as api from "../api/endpoints";
import { ApiError } from "../api/client";
import type { Folder, SavedItem } from "../api/types";
import { SavedItemCard } from "../components/SavedItemCard";
import { Sheet } from "../components/Sheet";
import { useDebouncedValue } from "../hooks/useDebouncedValue";

const FILTERS = [
  { id: "all", label: "All", types: null },
  { id: "link", label: "Links", types: ["article", "youtube", "instagram", "tiktok", "facebook"] },
  { id: "document", label: "Documents", types: ["document"] },
  { id: "voice", label: "Voice", types: ["voice_note"] },
  { id: "note", label: "Notes", types: ["note"] },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

const UNSORTED_ID = "__unsorted__";

const GRID = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3";
// A scrolling row on phones, a stacked list in the desktop sidebar.
const RAIL = "flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0";
const SECONDARY_BUTTON =
  "h-11 px-5 rounded-full bg-surface border border-text-secondary/20 text-text-secondary text-sm font-medium hover:text-accent-ink disabled:opacity-50";

function chipClass(active: boolean): string {
  return `h-11 shrink-0 flex items-center gap-2 px-4 rounded-full border text-sm font-medium transition-colors lg:justify-between ${
    active
      ? "bg-accent border-accent text-accent-contrast"
      : "bg-surface border-text-secondary/15 text-text-secondary hover:text-text-primary"
  }`;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

function plural(count: number): string {
  return `${count} ${count === 1 ? "save" : "saves"}`;
}

export function Library() {
  const [items, setItems] = useState<SavedItem[] | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterId>("all");
  const [folderId, setFolderId] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query.trim(), 300);
  // Results are tagged with their query, so an older response is never shown for a newer one.
  const [search, setSearch] = useState<{ query: string; results: SavedItem[]; error: string | null } | null>(null);

  const [selected, setSelected] = useState<Set<string> | null>(null); // null = not selecting
  const [sheet, setSheet] = useState<"delete" | "reorganise" | "reorganised" | null>(null);
  const [busy, setBusy] = useState(false);

  function refresh() {
    return Promise.all([api.listSavedItems(), api.listFolders()]).then(([savedItems, folderList]) => {
      setItems(savedItems);
      setFolders(folderList);
      setLoadError(null);
    });
  }

  function load() {
    refresh().catch((err) => setLoadError(errorMessage(err, "Couldn't load your library")));
  }

  useEffect(load, []);

  useEffect(() => {
    if (!debouncedQuery) return;
    let cancelled = false;
    api
      .searchSavedItems(debouncedQuery)
      .then((results) => {
        if (!cancelled) setSearch({ query: debouncedQuery, results, error: null });
      })
      .catch((err) => {
        if (!cancelled) setSearch({ query: debouncedQuery, results: [], error: errorMessage(err, "Search failed") });
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery]);

  const searchMode = debouncedQuery.length > 0;
  const currentSearch = search && search.query === debouncedQuery ? search : null;
  const loading = searchMode ? !currentSearch : items === null && !loadError;
  const error = searchMode ? currentSearch?.error ?? null : loadError;

  const folderOf = (item: SavedItem) => (folders.some((f) => f.id === item.folder_id) ? item.folder_id : UNSORTED_ID);
  const types: readonly string[] | null = FILTERS.find((f) => f.id === filter)?.types ?? null;
  const shown = (searchMode ? currentSearch?.results ?? [] : items ?? []).filter(
    (item) => (!types || types.includes(item.source_type)) && (!folderId || folderOf(item) === folderId),
  );
  const unsortedCount = (items ?? []).filter((item) => folderOf(item) === UNSORTED_ID).length;
  const folderChips = [
    ...folders.map((f) => ({ id: f.id, name: f.name, count: (items ?? []).filter((i) => i.folder_id === f.id).length })),
    ...(folders.length > 0 && unsortedCount > 0 ? [{ id: UNSORTED_ID, name: "Unsorted", count: unsortedCount }] : []),
  ];

  // Only what is on screen can be deleted, even if a filter change hid an earlier pick.
  const picked = selected ? shown.filter((item) => selected.has(item.id)) : [];
  const libraryEmpty = !searchMode && items?.length === 0;
  const filtersActive = filter !== "all" || folderId !== null;

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function clearFilters() {
    setFilter("all");
    setFolderId(null);
    setQuery("");
  }

  async function handleDelete() {
    setBusy(true);
    setActionError(null);
    const ids = picked.map((item) => item.id);
    const outcomes = await Promise.allSettled(ids.map((id) => api.deleteSavedItem(id)));
    const deleted = new Set(ids.filter((_, i) => outcomes[i].status === "fulfilled"));
    const failed = ids.filter((id) => !deleted.has(id));
    const keep = (item: SavedItem) => !deleted.has(item.id);
    setItems((current) => current?.filter(keep) ?? null);
    setSearch((current) => current && { ...current, results: current.results.filter(keep) });
    setSelected(failed.length > 0 ? new Set(failed) : null);
    if (failed.length > 0) setActionError(`Couldn't delete ${plural(failed.length)}. Try again.`);
    setSheet(null);
    setBusy(false);
  }

  async function handleReorganise() {
    setBusy(true);
    setActionError(null);
    try {
      await api.recomputeFolders();
      setFolderId(null); // folder ids change on every rebuild
      await refresh();
      setSheet("reorganised");
    } catch (err) {
      setActionError(errorMessage(err, "Couldn't re-organise your folders"));
      setSheet(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[1200px] mx-auto px-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-text-primary text-[28px] leading-tight font-bold">Library</h2>
        {!libraryEmpty && items && (
          <button
            type="button"
            onClick={() => setSelected(selected ? null : new Set())}
            className="h-11 px-3 text-accent-ink text-sm font-medium"
          >
            {selected ? "Done" : "Select"}
          </button>
        )}
      </div>

      <div className="h-[52px] flex items-center gap-3 px-4 rounded-[14px] bg-surface border border-text-secondary/20 focus-within:ring-2 focus-within:ring-accent">
        <Search size={18} className="text-text-secondary shrink-0" />
        <input
          type="text"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search titles, words, sources"
          aria-label="Search titles, words, sources"
          className="flex-1 min-w-0 bg-transparent outline-none text-text-primary placeholder:text-text-secondary"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="w-11 h-11 -mr-3 flex items-center justify-center text-text-secondary shrink-0"
          >
            <X size={18} />
          </button>
        )}
      </div>

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <aside className="flex flex-col gap-3 min-w-0">
          <div className={RAIL} role="group" aria-label="Filter by type">
            {FILTERS.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={chipClass(filter === id)}>
                {label}
              </button>
            ))}
          </div>

          {items && items.length > 0 && (
            <div className="flex flex-col gap-1 min-w-0 lg:border-t lg:border-line lg:pt-3">
              <div className={RAIL} role="group" aria-label="Folders">
              {folderChips.map((folder) => {
                const active = folderId === folder.id;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFolderId(active ? null : folder.id)}
                    className={chipClass(active)}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FolderIcon size={16} strokeWidth={1.5} className="shrink-0" />
                      <span className="truncate max-w-40">{folder.name}</span>
                    </span>
                    <span className="text-xs opacity-70">{folder.count}</span>
                  </button>
                );
              })}
              </div>
              <button
                type="button"
                onClick={() => setSheet("reorganise")}
                className="h-11 self-start flex items-center gap-2 px-4 rounded-full text-sm font-medium text-accent-ink"
              >
                <RefreshCw size={16} strokeWidth={1.5} />
                Re-organise
              </button>
            </div>
          )}
        </aside>

        <div className="flex flex-col gap-3 min-w-0">
          {actionError && (
            <p role="alert" className="text-error text-sm">
              {actionError}
            </p>
          )}

          {error && (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p role="alert" className="text-error text-sm">
                {error}
              </p>
              {!searchMode && (
                <button type="button" onClick={load} className={SECONDARY_BUTTON}>
                  Retry
                </button>
              )}
            </div>
          )}

          {loading && (
            <div className={GRID} role="status" aria-label="Loading">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="glass-card rounded-2xl h-[104px] p-3 flex gap-3 animate-pulse motion-reduce:animate-none">
                  <div className="w-16 h-16 rounded-xl bg-text-secondary/15 shrink-0" />
                  <div className="flex-1 flex flex-col gap-2 pt-1">
                    <div className="h-3 rounded-full bg-text-secondary/15" />
                    <div className="h-3 w-2/3 rounded-full bg-text-secondary/15" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!loading && !error && shown.length === 0 && (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              {libraryEmpty ? (
                <>
                  <p className="font-heading text-text-primary text-lg font-semibold">Nothing here yet</p>
                  <p className="text-text-secondary text-sm">Your saves will show up here.</p>
                  <Link to="/save" className="btn-accent h-[52px] w-full max-w-xs rounded-full flex items-center justify-center font-medium">
                    Save
                  </Link>
                </>
              ) : folderId && filter === "all" && !searchMode ? (
                <>
                  <p className="font-heading text-text-primary text-lg font-semibold">This folder is empty</p>
                  <button type="button" onClick={() => setFolderId(null)} className={SECONDARY_BUTTON}>
                    Show all saves
                  </button>
                </>
              ) : (
                <>
                  <p className="font-heading text-text-primary text-lg font-semibold">
                    {searchMode ? <>No results for &ldquo;{debouncedQuery}&rdquo;</> : "Nothing matches these filters"}
                  </p>
                  <p className="text-text-secondary text-sm">
                    {filtersActive ? "Try clearing the filters." : "Try a different word."}
                  </p>
                  <button type="button" onClick={clearFilters} className={SECONDARY_BUTTON}>
                    {filtersActive ? "Clear filters" : "Clear search"}
                  </button>
                </>
              )}
            </div>
          )}

          {!loading && (
            <div className={`${GRID} ${selected ? "pb-20" : ""}`}>
              <AnimatePresence mode="popLayout">
                {shown.map((item) => (
                  <SavedItemCard
                    key={item.id}
                    item={item}
                    selecting={selected !== null}
                    selected={selected?.has(item.id)}
                    onToggleSelect={() => toggle(item.id)}
                    onLongPress={() => setSelected(new Set([item.id]))}
                  />
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      {selected && (
        <div className="fixed bottom-28 inset-x-5 z-50 mx-auto max-w-sm glass-card rounded-full flex items-center justify-between gap-2 pl-5 pr-2 py-2">
          <span className="text-text-primary text-sm font-medium" aria-live="polite">
            {picked.length} selected
          </span>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setSelected(null)} className="h-11 px-3 text-text-secondary text-sm font-medium">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => setSheet("delete")}
              disabled={picked.length === 0}
              className="h-11 px-5 rounded-full bg-error text-white text-sm font-medium disabled:opacity-50"
            >
              Delete
            </button>
          </div>
        </div>
      )}

      <AnimatePresence>
        {sheet === "delete" && (
          <Sheet title={`Delete ${plural(picked.length)}?`} onClose={() => !busy && setSheet(null)}>
            <p className="text-text-secondary text-sm">This can&rsquo;t be undone.</p>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleDelete}
              disabled={busy}
              className="h-[52px] rounded-full bg-error text-white font-medium disabled:opacity-50"
            >
              {busy ? "Deleting..." : "Delete"}
            </motion.button>
          </Sheet>
        )}
        {sheet === "reorganise" && (
          <Sheet title="Re-organise folders?" onClose={() => !busy && setSheet(null)}>
            <p className="text-text-secondary text-sm">
              Pepper regroups your saves by topic. Your current folders and their names are replaced.
            </p>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleReorganise}
              disabled={busy}
              className="btn-accent h-[52px] rounded-full font-medium disabled:opacity-50"
            >
              {busy ? "Re-organising..." : "Re-organise"}
            </motion.button>
          </Sheet>
        )}
        {sheet === "reorganised" && (
          <Sheet title="Your folders" onClose={() => setSheet(null)}>
            {folders.length === 0 ? (
              <p className="text-text-secondary text-sm">No groups yet. Save a few more on the same topic.</p>
            ) : (
              <ul className="flex flex-col gap-2 max-h-[50vh] overflow-y-auto">
                {folders.map((f) => (
                  <li key={f.id} className="flex justify-between gap-3 text-sm">
                    <span className="text-text-primary truncate">{f.name}</span>
                    <span className="text-text-secondary">{f.item_count}</span>
                  </li>
                ))}
              </ul>
            )}
          </Sheet>
        )}
      </AnimatePresence>
    </div>
  );
}
