import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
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
import { guardPanelSearch } from "./panel-keyboard";
import { useSelectionSearch } from "./useSelectionSearch";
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
import { SearchToolbar } from "./SearchToolbar";
import { DuplicateUndoBanner } from "./DuplicateUndoBanner";
import { BulkActionBar, DuplicateActions, type DuplicatePreview } from "./BulkActionBar";
import {
  bulkAddTag,
  bulkDeleteBookmarks,
  bulkMoveBookmarks,
  deleteDuplicates,
} from "./bulk-triage";
import { isOlderThanSixMonths, sortBookmarks, type LibrarySort } from "./library-sort";

import { folderShortcut } from "./folder-shortcuts";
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
  // A fixed fragment works on first load and on a reused library tab.
  // Consume it once, preserving any editor, review or in-flight operation.
  useEffect(() => {
    function openShortcut() {
      const shortcut = folderShortcut(window.location.hash.slice(1));
      if (!shortcut) return;
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
      if (
        bulkBusy ||
        target ||
        preview ||
        document.querySelector('dialog[open], [aria-modal="true"]')
      )
        return;
      setTool((current) => current ?? shortcut.tool);
    }
    openShortcut();
    window.addEventListener("hashchange", openShortcut);
    return () => window.removeEventListener("hashchange", openShortcut);
  }, [bulkBusy, target, preview]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [sort, setSort] = useState<LibrarySort>("relevance");
  const [untagged, setUntagged] = useState(false);
  const [older, setOlder] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const drawerDialog = useRef<HTMLDialogElement>(null);
  const [compact, setCompact] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    if (!compact || !drawer) return;
    const node = drawerDialog.current!;
    node.showModal();
    return () => node.close();
  }, [compact, drawer]);
  const { recovery, canMove, onChange, pendingId, feedback } = useMoveReview(data, refresh);
  const results = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [guarded, setGuarded] = useState(false);
  const searchLibrary = useCallback((text: string) => {
    setGuarded(false);
    // Keep any open editor and its draft intact. Only change the results behind it.
    setDrawer(false);
    setView("library");
    setScopeId(null);
    setTag(null);
    setOlder(false);
    setUntagged(false);
    setSort("relevance");
    setPreview(undefined);
    setSelected(new Set());
    setFocusedId(null);
    setQuery(text);
    if (!document.querySelector("dialog[open], [aria-modal='true']")) {
      search.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, []);
  const isPanel = useSelectionSearch(searchLibrary);
  const showAddressKeys = isPanel && navigator.platform.startsWith("Linux");
  useEffect(() => {
    if (showAddressKeys && search.current) return guardPanelSearch(search.current, setGuarded);
    return undefined;
  }, [showAddressKeys]);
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
    setDrawer(false);
    setView(next);
    setSelected(new Set());
    setFocusedId(null);
  };
  const changeFolder = (id: string | null) => {
    setDrawer(false);
    setScopeId(id);
  };
  useEffect(() => {
    const onResize = () => {
      const small = window.innerWidth < 768;
      if (!small) setDrawer(false);
      setCompact(small);
    };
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
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        (event.target instanceof Element && event.target.closest("dialog,[aria-modal='true']"))
      )
        return;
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
      if (
        typingInField(event.target) ||
        (event.target instanceof Element && event.target.closest("button,[role='button']"))
      )
        return;
      const ids = visibleBookmarks.map((bookmark) => bookmark.id);
      if (!ids.length) return;
      const index = focusedId ? ids.indexOf(focusedId) : -1;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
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
      if (
        event.key === "Enter" &&
        !(event.target instanceof HTMLAnchorElement) &&
        isSafeBookmarkUrl(current.url)
      ) {
        event.preventDefault();
        window.open(current.url, "_blank", "noopener,noreferrer");
      }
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
  const searching = query.trim().length > 0;
  const heading =
    view === "library"
      ? (folder?.name ?? t(searching ? "bookmarks_search_label" : "bookmarks_recent"))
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
          className={`flex min-w-0 items-center gap-3 rounded-lg px-3 py-2.5 text-start text-body font-medium transition-colors ${FOCUS} ${view === id ? "bg-segment-on text-segment-on-ink font-semibold" : "text-muted hover:bg-control hover:text-ink"}`}
        >
          <Icon className="shrink-0" name={icon} size={18} />
          <span className="min-w-0 truncate">{label}</span>
          {id === "notes" && data.paused.length > 0 && (
            <Icon className="ms-auto shrink-0" name="alert-triangle" />
          )}
        </button>
      ))}
    </nav>
  );

  const combined = searching && !compact && view === "library" && !scopeId;
  const resultHeader = (
    <div
      className={`flex min-w-0 flex-1 flex-wrap items-center justify-between gap-1 md:flex-nowrap md:gap-3 ${combined ? "" : "mb-1 border-b border-line pb-2 md:mt-4 md:pb-3"}`}
    >
      <div className="flex min-w-0 items-center gap-2.5 max-md:order-last">
        <h2
          dir="auto"
          className="min-w-0 truncate text-heading font-semibold md:text-title tracking-tight"
        >
          {combined ? t("bookmarks_assistant_find") : heading}
        </h2>
        <span
          role="status"
          className="shrink-0 rounded-md bg-raised px-2 py-0.5 text-label font-medium tabular-nums text-faint"
        >
          {view === "filing" && !filing
            ? t("common_working")
            : filing !== "failed" && tp("bookmarks_results_count", total)}
        </span>
      </div>
      <div className="flex min-w-0 items-center gap-2 max-md:mb-2 max-md:w-full">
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
          <Icon name="sort" className="hidden shrink-0 md:block" />
          <select
            aria-label={t("bookmarks_sort_label")}
            className={`h-8 min-w-0 max-w-full truncate rounded-lg px-1 text-caption font-medium text-muted max-md:h-9 max-md:border max-md:px-2 ${FOCUS}`}
            value={sort === "relevance" && !searching ? "newest" : sort}
            onChange={(event) => setSort(event.target.value as LibrarySort)}
          >
            {searching && <option value="relevance">{t("bookmarks_sort_relevance")}</option>}
            <option value="newest">{t("bookmarks_sort_newest")}</option>
            <option value="oldest">{t("bookmarks_sort_oldest")}</option>
            <option value="az">{t("bookmarks_sort_az")}</option>
            <option value="domain">{t("bookmarks_sort_domain")}</option>
          </select>
        </label>
      </div>
    </div>
  );
  const sidebar = (
    <aside className="flex h-full w-full flex-col gap-5 overflow-y-auto border-line bg-canvas p-4 md:border-e md:pb-5 md:pt-7">
      {compact ? (
        <div className="flex items-center justify-between">
          <h2 className="ps-2 text-heading font-semibold">{t("bookmarks_compact_menu")}</h2>
          <IconButton
            aria-label={t("options_bookmarks_close_button")}
            onClick={() => setDrawer(false)}
            size="sm"
          >
            <Icon name="x" />
          </IconButton>
        </div>
      ) : (
        <LibraryHeader
          count={data.bookmarks.length}
          compact={false}
          drawerOpen={drawer}
          onToggleDrawer={() => setDrawer((open) => !open)}
        />
      )}
      {nav}
      <div className="-mx-1 flex min-h-36 flex-1 flex-col border-t border-line pt-4">
        <h2 className="mb-1.5 px-4 text-label font-semibold uppercase tracking-wider text-faint">
          {t("bookmarks_folders_nav_label")}
        </h2>
        <FolderRail
          folders={data.folders}
          total={data.bookmarks.length}
          selectedId={scopeId}
          onSelect={changeFolder}
        />
      </div>
      <div className="space-y-0.5 border-t border-line pt-2.5">
        <details className="group/tools">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-3 rounded-lg px-3 text-body font-medium text-muted hover:bg-control">
            <Icon name="database" size={17} />
            {t("library_backups")}
            <Icon
              name="chevron-right"
              className="ms-auto group-open/tools:rotate-90 rtl:group-open/tools:-rotate-90"
            />
          </summary>
          <div className="px-2 py-3">
            <BackupPanel onChange={refresh} />
          </div>
        </details>
        <button
          type="button"
          aria-haspopup="dialog"
          className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-body font-medium text-muted hover:bg-control"
          onClick={() => {
            setDrawer(false);
            setTool("edit");
          }}
        >
          <Icon name="settings" size={17} />
          {t("popup_tile_settings_title")}
        </button>
        <label className="flex min-h-10 items-center gap-3 px-3 text-body font-medium text-muted">
          <Icon name="palette" size={17} />
          {t("options_theme_label")}
          <select
            className="ms-auto max-w-[55%] truncate rounded-lg border border-line px-2 py-1 text-caption font-normal text-muted"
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
        <div className="flex items-center gap-2 px-3 pt-2 text-label text-faint">
          <Icon name="shield" size={15} className="shrink-0 text-success" />
          {t("bookmarks_local_privacy")}
        </div>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen bg-surface md:flex">
      {compact ? (
        drawer && (
          <dialog
            ref={drawerDialog}
            aria-label={t("bookmarks_compact_menu")}
            className="m-0 ms-0 me-auto h-dvh max-h-full w-[min(20rem,88vw)] bg-canvas p-0 text-ink shadow-float backdrop:bg-scrim/40 rtl:ms-0 rtl:me-auto"
            onCancel={() => setDrawer(false)}
            onClick={(event) => {
              if (event.target === event.currentTarget) setDrawer(false);
            }}
          >
            {sidebar}
          </dialog>
        )
      ) : (
        <div className="sticky top-0 h-screen w-60 shrink-0 lg:w-64 xl:w-[17rem]">{sidebar}</div>
      )}
      <main className="mx-auto min-w-0 max-w-screen-xl flex-1 px-3 pb-16 pt-3 sm:px-6 sm:pt-5 lg:px-9 lg:pt-7 xl:px-12">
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
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-faint hover:bg-control ${FOCUS}`}
                onClick={() => setTool("edit")}
              >
                <Icon name="settings" />
              </button>
            </LibraryHeader>
          </div>
        )}
        <SearchToolbar
          tags={tags}
          tag={tag}
          older={older}
          untagged={untagged}
          onTag={setTag}
          onOlder={setOlder}
          onUntagged={setUntagged}
          showTip={!data.bookmarks.length && !query}
        >
          <Search
            inputRef={search}
            guarded={guarded}
            describedBy={showAddressKeys ? "panel-address-help" : undefined}
            query={query}
            onQuery={(next) => {
              setQuery(next);
              setFocusedId(null);
            }}
            onBrowse={(open) => {
              // A virtualized list may render a later row first after scrolling.
              const first = visibleBookmarks[0];
              if (!first) return;
              if (open && isSafeBookmarkUrl(first.url)) {
                window.open(first.url, "_blank", "noopener,noreferrer");
                return;
              }
              setFocusedId(first.id);
              const list = results.current;
              if (!list) return;
              const focusFirst = () => {
                const row = list.querySelector<HTMLElement>(
                  `[data-bookmark-id="${CSS.escape(first.id)}"]`,
                );
                (row?.querySelector("a") ?? row)?.focus();
              };
              if (list.firstElementChild?.scrollTop) {
                list.firstElementChild.scrollTop = 0;
                requestAnimationFrame(focusFirst);
              } else focusFirst();
            }}
          />
        </SearchToolbar>
        {showAddressKeys && (
          <div
            id="panel-address-help"
            role="status"
            className={`-mt-1 mb-3 flex flex-wrap items-center gap-1.5 text-caption md:-mt-3 ${guarded ? "rounded-lg bg-accent-soft px-3 py-2 text-accent-text" : "text-faint"}`}
          >
            <span>{t("panel_address_bar")}</span>
            <span dir="ltr" className="inline-flex items-center gap-1.5">
              <kbd className="rounded border border-line bg-surface px-1 font-sans font-medium text-muted">
                F6
              </kbd>
              <span aria-hidden="true">→</span>
              <kbd className="rounded border border-line bg-surface px-1 font-sans font-medium text-muted">
                Ctrl+L
              </kbd>
            </span>
            {guarded && <span className="basis-full">{t("panel_resume_editing")}</span>}
          </div>
        )}
        {view === "library" && !scopeId && (
          <OrganizeBar
            key={searching ? "search" : "organize"}
            searching={searching}
            searchHeader={combined ? resultHeader : null}
            data={data}
            open={setTool}
          />
        )}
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
            className="mb-4 flex flex-wrap items-center gap-2 max-md:flex-nowrap max-md:overflow-x-auto max-md:p-1 max-md:[&_button]:shrink-0"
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
                className="max-w-full !rounded-full !border-line !bg-surface !px-3 !text-muted !shadow-none hover:!border-accent/40 hover:!text-link"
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
        {!combined && resultHeader}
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
          onFocusCapture={(event) => {
            // Leave clicks on row actions and checkboxes to the browser.
            // Scrolling the row on pointer-down would move it before release.
            if (!(event.target instanceof HTMLAnchorElement)) return;
            const row = event.target.closest<HTMLElement>("[data-bookmark-id]");
            if (row) setFocusedId(row.dataset.bookmarkId ?? null);
          }}
          className="bg-surface"
          onKeyDown={(event) => {
            if (
              !(event.target instanceof HTMLAnchorElement) ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.nativeEvent.isComposing ||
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
              query={query}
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
                {(query || scopeId || tag || older || untagged || view !== "library") && (
                  <Button className="mt-4" onClick={() => searchLibrary("")}>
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
          key={target.kind}
          onReview={setTarget}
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
