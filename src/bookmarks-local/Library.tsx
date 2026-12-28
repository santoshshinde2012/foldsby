import { lazy, Suspense, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { ErrorState, FOCUS, FolderRail } from "../bookmarks/components";
import { BrandMark } from "../components/ui/BrandMark";
import { Icon } from "../components/icons";
import { Button, IconButton } from "../components/ui/Button";
import { ConfirmActions, useTwoStepConfirm } from "../components/ui/confirm";
import { formatDateTime, t, tp } from "../i18n";
import { useTheme } from "../lib/theme";
import { BOOKMARK_ASSISTANT_LIMITS, bookmarksInScope } from "../lib/bookmarks/assistant";
import {
  isWebUrl as supportsNote,
  reapproveBookmarkKnowledge,
  setBookmarkKnowledge,
  type BookmarkKnowledgeReviewItem,
} from "../lib/bookmarks/knowledge";
import { parseTemporalQuery, searchBookmarks } from "../lib/bookmarks/search";
import { BRAND_TILE } from "../tokens/scale";
import { BookmarkDialog, type ReviewTarget } from "./BookmarkDialog";
import { useLibrary, type LibraryData } from "./library-data";
import { useMoveReview } from "./useMoveReview";
import { Results, Search, type ResultGroup } from "./Results";
import { useDuplicateReview, useFilingReview } from "./review";
import { SUGGESTION_SAMPLE_SIZE, suggestedSearches } from "./suggestions";
import { editable } from "./folders/refactor";
import { SaveReview } from "./suggestions/SaveReview";
import { SavePopup } from "./suggestions/SavePopup";
import { BackupPanel } from "./BackupPanel";
import { readDeletedDuplicate, undoDeletedDuplicate } from "./duplicate-undo";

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

function Workspace({ data, refresh }: { data: LibraryData; refresh: () => void }): JSX.Element {
  const { pref, setPref } = useTheme();
  const [view, setView] = useState<View>("library");
  const [query, setQuery] = useState("");
  const [scopeId, setScopeId] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [target, setTarget] = useState<ReviewTarget | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [duplicateUndo, setDuplicateUndo] = useState(false);
  const { recovery, canMove, onChange, pendingId, feedback } = useMoveReview(data, refresh);
  const results = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const folder = data.folders.find((f) => f.id === scopeId);
  const scoped = useMemo(() => bookmarksInScope(data, scopeId), [data, scopeId]);
  const scope = useMemo(
    () => (tag ? scoped.filter((bookmark) => bookmark.tags?.includes(tag)) : scoped),
    [scoped, tag],
  );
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
    return searchBookmarks(items, query).map(({ bm }) => ({ key: bm.id, members: [bm] }));
  }, [scope, query, view, duplicates, filing]);
  const suggestions = useMemo(() => {
    if (view !== "library" || query.trim()) return [];
    return suggestedSearches(
      groups.slice(0, SUGGESTION_SAMPLE_SIZE).map((group) => group.members[0]!),
    );
  }, [groups, view, query]);
  const total = filing && filing !== "failed" ? filing.matchCount : groups.length;
  const range = parseTemporalQuery(query.trim(), Date.now()).range;
  const changeView = (next: View) => {
    setView(next);
  };
  const changeFolder = (id: string | null) => {
    setScopeId(id);
  };
  useEffect(() => {
    const read = () => {
      void readDeletedDuplicate().then((record) => setDuplicateUndo(!!record));
    };
    chrome.storage.session.onChanged.addListener(read);
    read();
    return () => chrome.storage.session.onChanged.removeListener(read);
  }, []);
  useEffect(() => {
    if (scopeId !== null && !folder) {
      setScopeId(null);
    }
  }, [scopeId, folder]);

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
  return (
    <div className="mx-auto min-h-screen max-w-7xl md:flex">
      <aside className="flex flex-col gap-5 border-line bg-raised px-4 py-5 md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:border-e lg:w-72 lg:px-5 lg:py-7">
        <header className="flex items-center gap-3 px-2">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-tile"
          >
            <BrandMark size={BRAND_TILE.md.mark} />
          </span>
          <div>
            <h1 className="text-heading font-semibold tracking-tight">
              {t("bookmarks_local_brand")}
            </h1>
            <p className="text-caption text-muted">
              {tp("bookmarks_header_status", data.bookmarks.length)}
            </p>
          </div>
        </header>
        <nav
          aria-label={t("bookmarks_assistant_title")}
          className="grid grid-cols-2 gap-1 md:grid-cols-1"
        >
          {views.map(([id, icon, label]) => (
            <button
              key={id}
              type="button"
              aria-current={view === id ? "page" : undefined}
              onClick={() => changeView(id)}
              className={`flex min-w-0 items-center gap-2.5 rounded-xl p-2.5 text-start text-body font-medium transition-colors ${FOCUS} ${view === id ? "bg-segment-on text-segment-on-ink" : "text-muted hover:bg-surface hover:text-ink"}`}
            >
              <Icon className="shrink-0" name={icon} />
              <span>{label}</span>
              {id === "notes" && data.paused.length > 0 && (
                <Icon className="ms-auto shrink-0" name="alert-triangle" />
              )}
            </button>
          ))}
        </nav>
        <div className="hidden min-h-0 flex-1 overflow-y-auto p-1 md:block">
          <h2 className="mb-2 px-2 text-micro font-semibold uppercase tracking-wide text-faint">
            {t("bookmarks_folders_nav_label")}
          </h2>
          <FolderRail
            folders={data.folders}
            total={data.bookmarks.length}
            selectedId={scopeId}
            onSelect={changeFolder}
          />
        </div>
        <div className="space-y-3 border-t border-line px-2 pt-4">
          <button
            type="button"
            aria-haspopup="dialog"
            className={`flex w-full items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2.5 text-body font-medium hover:border-line-strong ${FOCUS}`}
            onClick={() => setSettings(true)}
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
      </aside>
      <main className="min-w-0 flex-1 px-4 pb-12 pt-5 sm:px-6 lg:px-10 lg:pt-7">
        <Search
          inputRef={search}
          query={query}
          onQuery={(next) => {
            setQuery(next);
          }}
          onBrowse={(open) => {
            const first = results.current?.querySelector("article")?.querySelector("a");
            if (!first) return;
            if (open) window.open(first.href, "_blank", "noopener,noreferrer");
            else first.focus();
          }}
        />
        <select
          aria-label={t("bookmarks_assistant_scope")}
          value={scopeId ?? ""}
          onChange={(e) => changeFolder(e.target.value || null)}
          className={`mt-3 w-full rounded-xl border border-line bg-surface p-2 text-body md:hidden ${FOCUS}`}
        >
          <option value="">{t("bookmarks_all_bookmarks")}</option>
          {data.folders.map((f) => (
            <option key={f.id} value={f.id} dir="auto">
              {f.path}
            </option>
          ))}
        </select>
        {tags.length > 0 && (
          <section aria-label={t("bookmarks_tags")} className="mt-3 flex flex-wrap gap-2">
            {tags.map((item) => (
              <Button
                key={item}
                size="sm"
                variant={tag === item ? "primary" : "secondary"}
                onClick={() => setTag(tag === item ? null : item)}
              >
                {item}
              </Button>
            ))}
          </section>
        )}
        {duplicateUndo && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-raised p-3">
            <p className="min-w-0 flex-auto text-body">{t("bookmarks_duplicate_undo")}</p>
            <Button
              size="sm"
              onClick={() =>
                void undoDeletedDuplicate()
                  .then((restored) => {
                    if (!restored) return;
                    setDuplicateUndo(false);
                    refresh();
                  })
                  .catch(() => undefined)
              }
            >
              {t("bookmarks_toast_undo")}
            </Button>
          </div>
        )}
        {suggestions.length > 0 && (
          <section
            aria-label={t("bookmarks_local_suggestions")}
            className="mt-3 flex flex-wrap items-center gap-2"
          >
            <span className="me-1 flex items-center gap-1.5 text-caption text-muted">
              <Icon name="sparkles" className="text-link" />
              {t("bookmarks_local_suggestions")}
            </span>
            {suggestions.map((term) => (
              <Button
                key={term}
                className="max-w-full"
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
        <div className="mb-3 mt-7 flex flex-wrap items-center justify-between gap-2">
          <h2 dir="auto" className="min-w-0 truncate text-display font-semibold tracking-tight">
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
            onClick={() => setSettings(true)}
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
          className="border-t border-line"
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
      {settings && (
        <Suspense fallback={null}>
          <Settings
            data={data}
            initial={scopeId}
            onClose={() => setSettings(false)}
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
        <Workspace data={data} refresh={refresh} />
      )}
    </>
  );
}
