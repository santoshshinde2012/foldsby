import { lazy, Suspense, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { ErrorState, FOCUS, FolderRail } from "../bookmarks/components";
import { Icon } from "../components/icons";
import { Button, IconButton } from "../components/ui/Button";
import { ConfirmActions, useTwoStepConfirm } from "../components/ui/confirm";
import { formatDateTime, t, tp } from "../i18n";
import { useTheme } from "../lib/theme";
import {
  isWebUrl as supportsNote,
  reapproveBookmarkKnowledge,
  setBookmarkKnowledge,
  type BookmarkKnowledgeReviewItem,
} from "../lib/bookmarks/knowledge";
import { bookmarksInScope } from "../lib/bookmarks/scope";
import { isSafeBookmarkUrl, parseTemporalQuery, searchBookmarks } from "../lib/bookmarks/search";
import { extractPhrases } from "../lib/bookmarks/search-phrases";
import { BOOKMARK_ASSISTANT_LIMITS } from "./assistant";
import { BookmarkDialog, type ReviewTarget } from "./BookmarkDialog";
import type { LibraryData } from "./library-data";
import { useLibrary } from "./useLibrary";
import { canFileIn } from "./moves";
import { useMoveReview } from "./useMoveReview";
import { Results, Search, type ResultGroup } from "./Results";
import { useDuplicateReview, useFilingReview } from "./review";
import { SUGGESTION_SAMPLE_SIZE, suggestedSearches } from "./suggestions";
import { editable } from "./folders/refactor";
import { SaveReview } from "./suggestions/SaveReview";
import { SavePopup } from "./suggestions/SavePopup";
import { BackupPanel } from "./BackupPanel";
import { undoBulkDelete, undoDeletedDuplicate } from "./duplicate-undo";
import { watchDeletionAvailability } from "./deletion-availability";
import { LibraryHeader } from "./LibraryHeader";
import { TagFilterBar } from "./TagFilterBar";
import { DuplicateUndoBanner } from "./DuplicateUndoBanner";
import { BulkActionBar, DuplicateActions, type DuplicatePreview } from "./BulkActionBar";
import {
  bulkAddTag,
  bulkDeleteBookmarks,
  bulkMoveBookmarks,
  deleteDuplicates,
} from "./bulk-triage";
import { isOlderThanSixMonths, sortBookmarks, type LibrarySort } from "./library-sort";

import { OrganizeBar, type LibraryTool } from "./OrganizeBar";

const TopicEditor = lazy(() =>
  import("./folders/TopicEditor").then((module) => ({ default: module.TopicEditor })),
);

const Settings = lazy(() =>
  import("./folders/Settings").then((module) => ({ default: module.Settings })),
);

const popup = new URLSearchParams(window.location.search).has("review");

type View = "library" | "notes" | "duplicates" | "filing";

function PausedNote({ item }: { item: BookmarkKnowledgeReviewItem }): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function update(remove: boolean) {
    setBusy(true);
    setFailed(false);
    try {
      if (remove) await setBookmarkKnowledge(item.bookmarkId, item.url, null, item.note);
      else if (item.currentUrl)
        await reapproveBookmarkKnowledge(
          item.bookmarkId,
          item.url,
          item.currentUrl,
          item.note,
          item.note,
        );
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const remove = useTwoStepConfirm({ onConfirm: () => update(true) });
  return (
    <section className="mb-3 space-y-2 rounded-xl border border-line p-4 text-body">
      <h3 className="font-semibold">
        {t(
          item.status === "deleted"
            ? "bookmarks_source_review_deleted"
            : "bookmarks_source_review_changed",
        )}
      </h3>
      <p className="break-all text-caption text-muted">
        {t("bookmarks_source_review_saved_url")} · <bdi dir="ltr">{item.url}</bdi>
      </p>
      {item.currentUrl && (
        <p className="break-all text-caption text-muted">
          {t("bookmarks_source_review_current_url")} · <bdi dir="ltr">{item.currentUrl}</bdi>
        </p>
      )}
      <p className="whitespace-pre-wrap break-words" dir="auto">
        {item.note}
      </p>
      <div className="flex flex-wrap gap-2">
        {supportsNote(item.currentUrl) && (
          <Button size="sm" disabled={busy} onClick={() => void update(false)}>
            {t("bookmarks_source_review_approve")}
          </Button>
        )}
        <ConfirmActions
          armed={remove.armed}
          busy={busy}
          onArm={remove.arm}
          onCancel={remove.cancel}
          onConfirm={remove.confirm}
          armLabel={t("bookmarks_source_review_remove")}
          confirmLabel={t("bookmarks_delete_confirm")}
        />
      </div>
      {failed && (
        <p role="alert" className="text-danger-ink">
          {t("bookmarks_local_failed")}
        </p>
      )}
    </section>
  );
}

function typingInField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" ||
      target.isContentEditable)
  );
}

function Workspace({
  data,
  refresh,
  theme: { pref, setPref },
}: {
  data: LibraryData;
  refresh: () => void;
  theme: ReturnType<typeof useTheme>;
}): JSX.Element {
  const [view, setView] = useState<View>("library");
  const [query, setQuery] = useState("");
  const [scopeId, setScopeId] = useState<string | null>(null);
  const [tool, setTool] = useState<LibraryTool | null>(null);
  const [target, setTarget] = useState<ReviewTarget | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [preview, setPreview] = useState<DuplicatePreview>();
  const [deletionUndo, setDeletionUndo] = useState({ single: false, bulk: false });
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState("");
  async function runBulk(task: () => Promise<unknown>, restoring = false) {
    if (bulkBusy) return;
    setBulkBusy(true);
    setBulkError("");
    try {
      await task();
      setSelected(new Set());
    } catch {
      setBulkError(t(restoring ? "bookmarks_restore_failed" : "bookmarks_bulk_failed"));
    } finally {
      refresh();
      setBulkBusy(false);
    }
  }
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [sort, setSort] = useState<LibrarySort>("relevance");
  const [untagged, setUntagged] = useState(false);
  const [older, setOlder] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [compact, setCompact] = useState(() => window.innerWidth < 768);
  const { recovery, canMove, onChange, pendingId, feedback } = useMoveReview(data, refresh);
  const results = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const folder = data.folders.find((f) => f.id === scopeId);
  const scoped = useMemo(() => bookmarksInScope(data, scopeId), [data, scopeId]);
  const scope = useMemo(() => {
    let rows = tag ? scoped.filter((bookmark) => bookmark.tags?.includes(tag)) : scoped;
    if (untagged) rows = rows.filter((bookmark) => !bookmark.tags?.length);
    if (older) rows = rows.filter((bookmark) => isOlderThanSixMonths(bookmark.dateAdded));
    return rows;
  }, [scoped, tag, untagged, older]);
  const tags = useMemo(
    () => [...new Set(data.bookmarks.flatMap((bookmark) => bookmark.tags ?? []))].sort(),
    [data.bookmarks],
  );
  const filing = useFilingReview(data, scopeId, query, view === "filing");
  const duplicates = useDuplicateReview(scope, query, view === "duplicates");
  const groups = useMemo<ResultGroup[]>(() => {
    if (duplicates) return duplicates.groups;
    if (view === "filing")
      return !filing || filing === "failed"
        ? []
        : filing.recommendations.map((proposal) => ({
            key: proposal.bookmark.id,
            members: [proposal.bookmark],
            proposal,
          }));
    const items = view === "notes" ? scope.filter((bm) => bm.note) : scope;
    const ranked = query.trim()
      ? searchBookmarks(items, query).map(({ bm }) => bm)
      : sortBookmarks(items, sort === "relevance" ? "newest" : sort, false);
    const ordered =
      query.trim() && sort !== "relevance" ? sortBookmarks(ranked, sort, true) : ranked;
    return ordered.map((bm) => ({ key: bm.id, members: [bm] }));
  }, [scope, query, view, duplicates, filing, sort]);
  const visibleBookmarks = useMemo(() => groups.flatMap((group) => group.members), [groups]);
  const writable = useMemo(
    () => new Set(data.folders.filter((f) => !f.unmodifiable).map((f) => f.id)),
    [data.folders],
  );
  const selectedBookmarks = useMemo(
    () =>
      visibleBookmarks.filter(
        (bookmark) =>
          selected.has(bookmark.id) && writable.has(bookmark.parentId) && bookmark.id !== pendingId,
      ),
    [visibleBookmarks, selected, writable, pendingId],
  );
  // Do not let a keep strategy silently remove a protected managed copy.
  const duplicateGroups = useMemo(
    () =>
      duplicates?.groups.filter((group) =>
        group.members.every((item) => writable.has(item.parentId) && item.id !== pendingId),
      ),
    [duplicates, writable, pendingId],
  );
  const activePreview = preview?.groups === duplicateGroups ? preview : undefined;
  const checked = useMemo(
    () => (activePreview ? new Set(activePreview.plan.remove.map((b) => b.id)) : selected),
    [activePreview, selected],
  );
  const suggestions = useMemo(() => {
    if (view !== "library" || query.trim()) return [];
    return suggestedSearches(
      groups.slice(0, SUGGESTION_SAMPLE_SIZE).map((group) => group.members[0]!),
    );
  }, [groups, view, query]);
  const total = filing && filing !== "failed" ? filing.matchCount : groups.length;
  const range = parseTemporalQuery(extractPhrases(query.trim()).text, Date.now()).range;
  const changeView = (next: View) => {
    setView(next);
    setSelected(new Set());
    setFocusedId(null);
  };
  const changeFolder = (id: string | null) => {
    setScopeId(id);
  };
  useEffect(() => {
    const onResize = () => setCompact(window.innerWidth < 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  useEffect(
    () =>
      watchDeletionAvailability(setDeletionUndo, () => setBulkError(t("bookmarks_restore_failed"))),
    [],
  );
  useEffect(() => {
    if (scopeId !== null && !folder) {
      setScopeId(null);
    }
  }, [scopeId, folder]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey) {
        if (event.key.toLowerCase() === "k") {
          event.preventDefault();
          search.current?.focus();
        }
        return;
      }
      if (event.key === "/" && !typingInField(event.target)) {
        event.preventDefault();
        search.current?.focus();
        return;
      }
      if (event.key === "Escape") {
        if (drawer) {
          setDrawer(false);
          return;
        }
        if (activePreview) {
          setPreview(undefined);
          return;
        }
        if (selected.size) {
          setSelected(new Set());
          return;
        }
      }
      if (typingInField(event.target) && event.target !== results.current) return;
      const ids = visibleBookmarks.map((bookmark) => bookmark.id);
      if (!ids.length) return;
      const index = focusedId ? ids.indexOf(focusedId) : -1;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (typingInField(event.target) && !(event.target instanceof HTMLAnchorElement)) return;
        event.preventDefault();
        const next =
          event.key === "ArrowDown"
            ? Math.min(ids.length - 1, Math.max(0, index + 1))
            : Math.max(0, index - 1);
        setFocusedId(ids[next] ?? null);
        return;
      }
      const current = visibleBookmarks.find((bookmark) => bookmark.id === focusedId);
      if (!current) return;
      if (event.key === "Enter" && isSafeBookmarkUrl(current.url)) {
        event.preventDefault();
        window.open(current.url, "_blank", "noopener,noreferrer");
      }
      if (typingInField(event.target)) return;
      const source = data.folders.find((folder) => folder.id === current.parentId);
      if (!source || source.unmodifiable || current.id === pendingId) return;
      if (event.key === "m" && canMove)
        setTarget({
          bookmark: current,
          kind: "move",
          folders: data.folders.filter((dest) => canFileIn(source, dest)),
        });
      if (event.key === "t") setTarget({ bookmark: current, kind: "tags" });
      if (event.key === "n") setTarget({ bookmark: current, kind: "note" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    visibleBookmarks,
    focusedId,
    data.folders,
    drawer,
    selected.size,
    pendingId,
    canMove,
    activePreview,
  ]);

  const views = [
    ["library", "search", t("bookmarks_assistant_find")],
    ["notes", "file-text", t("bookmarks_local_notes")],
    ["duplicates", "copy", t("bookmarks_assistant_duplicates")],
    ["filing", "folder-move", t("bookmarks_assistant_filing")],
  ] as const;
  const heading =
    view === "library"
      ? (folder?.name ?? t(query.trim() ? "bookmarks_search_label" : "bookmarks_recent"))
      : views.find(([id]) => id === view)![2];
  const notice = duplicates
    ? t("bookmarks_assistant_duplicate_hint")
    : view === "filing"
      ? t("bookmarks_assistant_filing_hint")
      : null;
  const showPaused = view === "notes" && data.paused.length > 0;
  const resetKey = `${view}|${query}|${scopeId}|${tag}|${untagged}|${older}|${sort}`;

  const nav = (
    <nav aria-label={t("bookmarks_assistant_title")} className="grid grid-cols-1 gap-1">
      {views.map(([id, icon, label]) => (
        <button
          key={id}
          type="button"
          aria-current={view === id ? "page" : undefined}
          onClick={() => changeView(id)}
          className={`flex min-w-0 items-center gap-3 rounded-lg px-3 py-2.5 text-start text-body font-medium transition-colors ${FOCUS} ${view === id ? "bg-segment-on text-segment-on-ink" : "text-muted hover:bg-control hover:text-ink"}`}
        >
          <Icon className="shrink-0" name={icon} />
          <span className="min-w-0 truncate">{label}</span>
          {id === "notes" && data.paused.length > 0 && (
            <Icon className="ms-auto shrink-0" name="alert-triangle" />
          )}
        </button>
      ))}
    </nav>
  );

  const tools = (
    <div className="space-y-3 border-t border-line px-1 pt-4">
      <button
        type="button"
        aria-haspopup="dialog"
        className={`flex w-full items-center gap-2.5 rounded-lg border border-line bg-chip px-3 py-2.5 text-body font-medium hover:border-line-strong hover:bg-control ${FOCUS}`}
        onClick={() => setTool("edit")}
      >
        <Icon name="settings" />
        {t("popup_tile_settings_title")}
        <Icon name="chevron-right" className="ms-auto text-muted" />
      </button>
      <BackupPanel onChange={refresh} />
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-caption text-muted">
          <Icon name="shield" className="shrink-0" />
          {t("bookmarks_local_privacy")}
        </div>
        <label className="flex items-center justify-between gap-2 text-caption text-muted">
          {t("options_theme_label")}
          <select
            className={`rounded-lg border border-line bg-surface px-2 py-1 text-ink ${FOCUS}`}
            value={pref}
            onChange={(event) => {
              const next = event.target.value;
              if (next === "system" || next === "light" || next === "dark") setPref(next);
            }}
          >
            <option value="system">{t("options_theme_auto")}</option>
            <option value="light">{t("options_theme_light")}</option>
            <option value="dark">{t("options_theme_dark")}</option>
          </select>
        </label>
      </div>
    </div>
  );

  return (
    <div className="mx-auto min-h-screen max-w-screen-2xl md:flex">
      {compact && drawer && (
        <button
          type="button"
          aria-label={t("options_bookmarks_close_button")}
          className="fixed inset-0 z-40 bg-scrim/60 md:hidden"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside
        className={`${
          compact
            ? drawer
              ? "fixed inset-y-0 start-0 z-50 flex w-[min(20rem,88vw)] overflow-y-auto shadow-float md:static md:z-auto md:w-64 md:shadow-none lg:w-72"
              : "hidden md:flex"
            : "flex"
        } flex-col gap-5 overflow-y-auto border-line bg-surface px-4 py-5 md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:border-e lg:w-72 lg:px-5 lg:py-7`}
      >
        {!compact && (
          <LibraryHeader
            count={data.bookmarks.length}
            compact={false}
            drawerOpen={drawer}
            onToggleDrawer={() => setDrawer((open) => !open)}
          />
        )}
        {nav}
        <div
          className={`min-h-28 flex-1 overflow-y-auto p-1 ${compact ? "block" : "hidden md:block"}`}
        >
          <h2 className="mb-2 px-2 text-micro font-medium uppercase tracking-wider text-faint">
            {t("bookmarks_folders_nav_label")}
          </h2>
          <FolderRail
            folders={data.folders}
            total={data.bookmarks.length}
            selectedId={scopeId}
            onSelect={changeFolder}
          />
        </div>
        {tools}
      </aside>
      <main className="min-w-0 flex-1 px-3 pb-16 pt-3 sm:px-6 sm:pt-5 lg:px-10 lg:pt-7">
        {compact && (
          <div className="mb-3">
            <LibraryHeader
              count={data.bookmarks.length}
              compact
              drawerOpen={drawer}
              onToggleDrawer={() => setDrawer((open) => !open)}
            >
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={t("popup_tile_settings_title")}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-chip hover:border-line-strong hover:bg-control ${FOCUS}`}
                onClick={() => setTool("edit")}
              >
                <Icon name="settings" />
              </button>
            </LibraryHeader>
          </div>
        )}
        {view === "library" && !scopeId && <OrganizeBar data={data} open={setTool} />}
        <Search
          inputRef={search}
          query={query}
          onQuery={(next) => {
            setQuery(next);
            setFocusedId(null);
          }}
          onBrowse={(open) => {
            const first = visibleBookmarks[0];
            const link = results.current?.querySelector("article")?.querySelector("a");
            if (!first) return;
            setFocusedId(first.id);
            if (open && link) window.open(link.href, "_blank", "noopener,noreferrer");
            else link?.focus();
          }}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            aria-label={t("bookmarks_assistant_scope")}
            value={scopeId ?? ""}
            onChange={(e) => changeFolder(e.target.value || null)}
            className={`min-h-9 min-w-0 flex-1 truncate rounded-lg border border-line bg-surface px-2 text-caption md:hidden ${FOCUS}`}
          >
            <option value="">{t("bookmarks_all_bookmarks")}</option>
            {data.folders.map((f) => (
              <option key={f.id} value={f.id} dir="auto">
                {f.path}
              </option>
            ))}
          </select>
          <label className="flex min-w-0 max-w-full items-center gap-2 text-caption text-muted max-md:max-w-[45%]">
            <span className="max-md:sr-only">{t("bookmarks_sort_label")}</span>
            <select
              aria-label={t("bookmarks_sort_label")}
              className={`h-8 min-w-0 max-w-full truncate rounded-lg border border-line bg-surface px-2 text-ink max-md:h-9 ${FOCUS}`}
              value={sort}
              onChange={(event) => setSort(event.target.value as LibrarySort)}
            >
              <option value="relevance">{t("bookmarks_sort_relevance")}</option>
              <option value="newest">{t("bookmarks_sort_newest")}</option>
              <option value="oldest">{t("bookmarks_sort_oldest")}</option>
              <option value="az">{t("bookmarks_sort_az")}</option>
              <option value="domain">{t("bookmarks_sort_domain")}</option>
            </select>
          </label>
          <div className="flex min-w-0 max-w-full flex-wrap gap-2 max-md:basis-full">
            <Button
              size="sm"
              aria-pressed={untagged}
              className="!h-auto min-h-8 max-w-full !whitespace-normal py-1"
              variant={untagged ? "primary" : "secondary"}
              onClick={() => setUntagged((value) => !value)}
            >
              {t("bookmarks_filter_untagged")}
            </Button>
            <Button
              size="sm"
              aria-pressed={older}
              className="!h-auto min-h-8 max-w-full !whitespace-normal py-1"
              variant={older ? "primary" : "secondary"}
              onClick={() => setOlder((value) => !value)}
            >
              {t("bookmarks_filter_older")}
            </Button>
          </div>
        </div>
        <TagFilterBar tags={tags} tag={tag} onTag={setTag} />
        {bulkError && (
          <p role="alert" className="mt-3 text-body text-danger-ink">
            {bulkError}
          </p>
        )}
        {deletionUndo.single && (
          <DuplicateUndoBanner
            busy={bulkBusy}
            message={t("bookmarks_duplicate_undo")}
            onUndo={() => void runBulk(undoDeletedDuplicate, true)}
          />
        )}
        {deletionUndo.bulk && (
          <DuplicateUndoBanner
            busy={bulkBusy}
            message={t("bookmarks_bulk_undo")}
            onUndo={() => void runBulk(undoBulkDelete, true)}
          />
        )}
        <BulkActionBar
          selection={selectedBookmarks}
          busy={bulkBusy}
          folders={data.folders}
          onMove={(destination, approvedEmpty) =>
            void runBulk(() => bulkMoveBookmarks(selectedBookmarks, destination, approvedEmpty))
          }
          onTag={(value) => void runBulk(() => bulkAddTag(selectedBookmarks, value))}
          onDelete={() => void runBulk(() => bulkDeleteBookmarks(selectedBookmarks))}
          onClear={() => setSelected(new Set())}
        />
        {duplicateGroups?.length && !selectedBookmarks.length ? (
          <DuplicateActions
            groups={duplicateGroups}
            proposal={activePreview}
            onPreview={setPreview}
            folders={data.folders}
            busy={bulkBusy}
            onDelete={(plan) => void runBulk(() => deleteDuplicates(plan))}
          />
        ) : null}
        {suggestions.length > 0 && (
          <section
            aria-label={t("bookmarks_local_suggestions")}
            className="mt-3 flex flex-wrap items-center gap-2"
          >
            <span
              className="me-1 flex items-center gap-1.5 text-caption text-muted"
              title={t("bookmarks_local_suggestions")}
            >
              <Icon name="sparkles" className="text-link" />
              <span className="max-md:sr-only">{t("bookmarks_local_suggestions")}</span>
            </span>
            {suggestions.map((term) => (
              <Button
                key={term}
                className="max-w-full !rounded-full !border-transparent !bg-accent-soft !px-2.5 !text-accent-text hover:!border-accent/40"
                size="sm"
                onClick={() => {
                  setQuery(term);
                  search.current?.focus();
                }}
              >
                <bdi className="truncate">{term}</bdi>
              </Button>
            ))}
          </section>
        )}
        {recovery}
        {canMove && view === "library" && !query && !scopeId && (
          <SaveReview data={data} onChange={onChange} />
        )}
        <div className="mb-3 mt-5 flex flex-wrap items-center justify-between gap-2 md:mt-7">
          <h2 dir="auto" className="min-w-0 truncate text-title font-semibold tracking-tight">
            {heading}
          </h2>
          <span role="status" className="text-caption tabular-nums text-muted">
            {view === "filing" && !filing
              ? t("common_working")
              : filing !== "failed" && tp("bookmarks_results_count", total)}
          </span>
        </div>
        {folder && (
          <div className="mb-2 flex items-center gap-1 text-caption text-muted">
            <span className="min-w-0 truncate" dir="auto">
              {folder.path}
            </span>
            <IconButton
              size="sm"
              aria-label={t("bookmarks_clear_folder_filter_label", { folder: folder.name })}
              onClick={() => changeFolder(null)}
            >
              <Icon name="x" />
            </IconButton>
          </div>
        )}
        {folder && editable(folder) && (
          <button
            type="button"
            className={`mb-4 flex w-full items-center gap-2 rounded-xl border border-line bg-raised px-3 py-2 text-start text-caption text-muted hover:border-line-strong ${FOCUS}`}
            onClick={() => setTool("edit")}
          >
            <Icon name="sparkles" className="shrink-0 text-link" />
            <span className="font-medium text-ink">{t("folders_context")}</span>
            <span dir="auto" className="min-w-0 flex-1 truncate">
              {data.contexts.get(folder.id) || t("folders_example")}
            </span>
            <Icon name="rewrite" className="shrink-0" />
          </button>
        )}
        {range && (
          <p className="mb-3 rounded-lg bg-raised p-2 text-caption text-muted">
            {formatDateTime(range.start, "date")} – {formatDateTime(range.end - 1, "date")} ·{" "}
            {t("bookmarks_date_chip_tooltip")}
          </p>
        )}
        {notice && <p className="mb-3 text-body leading-relaxed text-muted">{notice}</p>}
        {duplicates?.groupsTruncated && (
          <p className="mb-3 text-body text-warn-ink">{t("options_bookmarks_dupes_truncated")}</p>
        )}
        {filing && filing !== "failed" && (
          <div className="mb-3 space-y-1 text-body text-muted">
            {filing.partial && (
              <p>
                {t("bookmarks_assistant_partial", {
                  examined: filing.examined,
                  total: filing.total,
                })}
              </p>
            )}
            {filing.matchCount > BOOKMARK_ASSISTANT_LIMITS.results && (
              <p>{t("bookmarks_assistant_cap", { count: BOOKMARK_ASSISTANT_LIMITS.results })}</p>
            )}
          </div>
        )}
        {showPaused && (
          <>
            <h3 className="mb-2 text-body font-semibold">{t("bookmarks_source_review_heading")}</h3>
            {data.paused.map((note) => (
              <PausedNote
                key={JSON.stringify([note.bookmarkId, note.url, note.note])}
                item={note}
              />
            ))}
          </>
        )}
        <div
          ref={results}
          className="rounded-xl border border-line bg-surface px-1.5 sm:px-3"
          onKeyDown={(event) => {
            if (
              !(event.target instanceof HTMLAnchorElement) ||
              !["ArrowUp", "ArrowDown"].includes(event.key)
            )
              return;
            event.preventDefault();
            const links = Array.from(event.currentTarget.querySelectorAll("a"));
            const next = links.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : -1);
            if (next < 0) search.current?.focus();
            else links[next]?.focus();
          }}
        >
          {filing === "failed" ? (
            <div role="alert" className="flex items-center gap-3 py-4 text-body">
              {t("bookmarks_assistant_failed")}
              <Button onClick={refresh}>{t("bookmarks_error_retry")}</Button>
            </div>
          ) : groups.length ? (
            <Results
              data={data}
              groups={groups}
              canMove={canMove}
              pendingId={pendingId}
              onReview={setTarget}
              selected={checked}
              selectionLocked={!!activePreview || bulkBusy}
              onToggle={(id) =>
                setSelected((current) => {
                  const next = new Set(current);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                })
              }
              focusedId={focusedId}
              resetKey={resetKey}
            />
          ) : (
            !showPaused &&
            (view !== "filing" || filing) && (
              <div className="mx-auto max-w-sm py-16 text-center">
                <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-tint text-tint-ink">
                  <Icon name={query ? "search" : "bookmark"} size={22} />
                </span>
                <p className="break-words text-heading font-semibold">
                  {query
                    ? t("bookmarks_empty_no_match_title", { query })
                    : data.bookmarks.length === 0
                      ? t("bookmarks_empty_title")
                      : view === "library" && folder
                        ? t("bookmarks_empty_folder_title", { folder: folder.name })
                        : t("bookmarks_assistant_empty")}
                </p>
                {data.bookmarks.length === 0 && (
                  <p className="mt-2 text-body text-muted">{t("bookmarks_local_empty")}</p>
                )}
                {(query || scopeId || view !== "library") && (
                  <Button
                    className="mt-4"
                    onClick={() => {
                      setQuery("");
                      changeFolder(null);
                      changeView("library");
                    }}
                  >
                    {t("bookmarks_empty_show_all")}
                  </Button>
                )}
              </div>
            )
          )}
        </div>
      </main>
      {tool === "topics" && (
        <Suspense fallback={null}>
          <TopicEditor
            bookmarks={data.bookmarks}
            topics={data.topics ?? []}
            onClose={() => setTool(null)}
            onChange={refresh}
          />
        </Suspense>
      )}
      {tool && tool !== "topics" && (
        <Suspense fallback={null}>
          <Settings
            data={data}
            initial={scopeId}
            start={tool}
            onClose={() => setTool(null)}
            onChange={onChange}
          />
        </Suspense>
      )}
      {target && (
        <BookmarkDialog
          target={target}
          canMove={canMove}
          data={data}
          onClose={() => setTarget(null)}
          onChange={onChange}
        />
      )}
      {feedback}
    </div>
  );
}

export function Library(): JSX.Element {
  const theme = useTheme();
  const { data, failed, refresh } = useLibrary();
  if (!data)
    return failed ? (
      <ErrorState onRetry={refresh} />
    ) : (
      <p role="status" className="p-6 text-body">
        {t("common_working")}
      </p>
    );
  return (
    <>
      {failed && (
        <div
          role="alert"
          className="flex items-center gap-3 bg-warn-soft p-3 text-body text-warn-ink"
        >
          {t("bookmarks_toast_refresh_failed")}
          <Button size="sm" onClick={refresh}>
            {t("bookmarks_error_retry")}
          </Button>
        </div>
      )}
      {popup ? (
        <SavePopup data={data} refresh={refresh} />
      ) : (
        <Workspace data={data} refresh={refresh} theme={theme} />
      )}
    </>
  );
}
