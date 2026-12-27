import { useEffect, useMemo, useRef, useState, type JSX, type RefObject } from "react";
import { FOCUS } from "../bookmarks/components";
import { Icon } from "../components/icons";
import { Button, IconButton } from "../components/ui/Button";
import { formatDateTime, t } from "../i18n";
import type { FilingRecommendation } from "../lib/bookmarks/assistant";
import { bookmarkDisplayTitle, isWebUrl as supportsNote } from "../lib/bookmarks/knowledge";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { unopenableReason, QUERY_LIMITS } from "../lib/bookmarks/search";
import { BookmarkLink, type ReviewTarget } from "./BookmarkDialog";
import type { LibraryData } from "./library-data";
import { canFileIn } from "./moves";

export interface ResultGroup {
  key: string;
  members: ManagerBookmark[];
  proposal?: FilingRecommendation;
}

export function Results({
  data,
  groups,
  canMove,
  pendingId,
  onReview,
}: {
  data: LibraryData;
  groups: ResultGroup[];
  canMove: boolean;
  pendingId: string | undefined;
  onReview: (review: ReviewTarget) => void;
}): JSX.Element {
  const folders = useMemo(() => new Map(data.folders.map((f) => [f.id, f])), [data.folders]);
  const paused = useMemo(() => new Set(data.paused.map((n) => n.bookmarkId)), [data.paused]);
  const windowed = groups.length > 80;
  const scroller = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({ start: 0, end: Math.min(groups.length, 80) });
  useEffect(() => {
    if (!windowed) {
      setRange({ start: 0, end: groups.length });
      return;
    }
    const node = scroller.current;
    if (!node) return;
    const row = 92;
    const update = () => {
      const start = Math.max(0, Math.floor(node.scrollTop / row) - 8);
      const visible = Math.ceil(node.clientHeight / row) + 16;
      setRange({ start, end: Math.min(groups.length, start + visible) });
    };
    update();
    node.addEventListener("scroll", update);
    return () => node.removeEventListener("scroll", update);
  }, [groups.length, windowed]);
  const visible = windowed ? groups.slice(range.start, range.end) : groups;
  return (
    <div ref={scroller} className={windowed ? "max-h-[70vh] overflow-y-auto" : undefined}>
      <ul className="divide-y divide-line">
        {windowed && range.start > 0 && (
          <li aria-hidden="true" style={{ height: range.start * 92 }} />
        )}
        {visible.map(({ key, members, proposal }) => (
          <li key={key} className="py-1">
            {members.length > 1 && (
              <p className="px-2 pt-3 text-caption font-semibold text-muted">
                {t("bookmarks_assistant_copies", { count: members.length })}
              </p>
            )}
            {members.map((bookmark) => {
              const folder = folders.get(bookmark.parentId);
              const editable = folder && !folder.unmodifiable && bookmark.id !== pendingId;
              const reason = unopenableReason(bookmark.url);
              const reviewMove = () =>
                onReview({
                  bookmark,
                  kind: "move",
                  folders: data.folders.filter((dest) => folder && canFileIn(folder, dest)),
                  ...(proposal ? { proposed: proposal.destination } : {}),
                });
              return (
                <article
                  key={bookmark.id}
                  aria-label={bookmarkDisplayTitle(bookmark)}
                  className="group rounded-xl px-2 py-3 hover:bg-raised focus-within:bg-raised"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:flex-nowrap">
                    <span
                      aria-hidden="true"
                      className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-tint text-heading font-semibold text-tint-ink sm:flex"
                    >
                      {Array.from(bookmark.host || bookmark.title)[0]?.toUpperCase() || (
                        <Icon name="bookmark" />
                      )}
                    </span>
                    <div className="min-w-0 basis-full text-lead sm:ms-1 sm:flex-1">
                      <BookmarkLink bookmark={bookmark} />
                      {reason && <p className="mt-1 text-caption text-warn-ink">{reason}</p>}
                      <div className="mt-1 flex items-center gap-2 text-caption text-muted">
                        {bookmark.host && (
                          <>
                            <span dir="ltr" className="max-w-[45%] truncate">
                              {bookmark.host}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="flex min-w-0 items-center gap-1">
                          <Icon name="folder" className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate" dir="auto" title={bookmark.folderPath}>
                            {bookmark.folderPath}
                          </span>
                        </span>
                      </div>
                      {bookmark.note && (
                        <p dir="auto" className="mt-1 truncate text-body text-muted">
                          {bookmark.note}
                        </p>
                      )}
                      {bookmark.tags && bookmark.tags.length > 0 && (
                        <p className="mt-1 flex flex-wrap gap-1 text-caption text-muted">
                          {bookmark.tags.map((item) => (
                            <span key={item} className="rounded-md bg-raised px-1.5 py-0.5">
                              {item}
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                    {bookmark.dateAdded > 0 && (
                      <span className="me-auto text-caption tabular-nums text-faint sm:me-2 sm:hidden lg:block">
                        {formatDateTime(bookmark.dateAdded, "date")}
                      </span>
                    )}
                    <div className="ms-auto flex gap-0.5">
                      {!reason && (
                        <IconButton
                          size="sm"
                          aria-label={t("bookmarks_local_related")}
                          title={t("bookmarks_local_related")}
                          onClick={() => onReview({ bookmark, kind: "related" })}
                        >
                          <Icon name="link" />
                        </IconButton>
                      )}
                      {supportsNote(bookmark.url) && !paused.has(bookmark.id) && (
                        <IconButton
                          size="sm"
                          aria-label={t("options_bookmarks_restore_note_label")}
                          title={t("options_bookmarks_restore_note_label")}
                          onClick={() => onReview({ bookmark, kind: "note" })}
                        >
                          <Icon name="file-text" className={bookmark.note ? "text-link" : ""} />
                        </IconButton>
                      )}
                      {supportsNote(bookmark.url) && (
                        <IconButton
                          size="sm"
                          aria-label={t("bookmarks_tags")}
                          title={t("bookmarks_tags")}
                          onClick={() => onReview({ bookmark, kind: "tags" })}
                        >
                          <Icon
                            name="sparkles"
                            className={bookmark.tags?.length ? "text-link" : ""}
                          />
                        </IconButton>
                      )}
                      {editable && !proposal && (
                        <IconButton
                          size="sm"
                          disabled={!canMove}
                          aria-label={t("bookmarks_move")}
                          title={t("bookmarks_move")}
                          onClick={reviewMove}
                        >
                          <Icon name="folder-move" />
                        </IconButton>
                      )}
                      {editable && (
                        <IconButton
                          size="sm"
                          aria-label={t("recorder_more_actions")}
                          title={t("recorder_more_actions")}
                          onClick={() =>
                            onReview({
                              bookmark,
                              kind: "manage",
                              copies: members.length > 1 ? members : [],
                            })
                          }
                        >
                          <Icon name="more" />
                        </IconButton>
                      )}
                    </div>
                  </div>
                  {members.length > 1 && (
                    <p dir="ltr" className="mt-1 break-all text-caption text-muted sm:ms-14">
                      {bookmark.url}
                    </p>
                  )}
                  {proposal && (
                    <div className="mt-2 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 sm:ms-14">
                      <Icon name="folder-move" className="text-link" />
                      <div className="min-w-0 flex-auto text-body">
                        <p dir="auto" className="break-words font-semibold">
                          {proposal.destination.path}
                        </p>
                        <p className="mt-1 break-words text-caption text-muted">
                          {t(
                            proposal.basis === "learned"
                              ? "bookmarks_assistant_learned"
                              : "bookmarks_assistant_heuristic",
                          )}{" "}
                          · <bdi>{proposal.rationale}</bdi>
                        </p>
                      </div>
                      <Button size="sm" onClick={reviewMove} disabled={!canMove || !editable}>
                        {t("bookmarks_assistant_review_move")}
                      </Button>
                    </div>
                  )}
                </article>
              );
            })}
          </li>
        ))}
        {windowed && range.end < groups.length && (
          <li aria-hidden="true" style={{ height: (groups.length - range.end) * 92 }} />
        )}
      </ul>
    </div>
  );
}

export function Search({
  inputRef,
  query,
  onQuery,
  onBrowse,
}: {
  inputRef: RefObject<HTMLInputElement>;
  query: string;
  onQuery: (value: string) => void;
  onBrowse: (open: boolean) => void;
}): JSX.Element {
  return (
    <div className="relative flex min-w-0 flex-1 items-center">
      <span className="pointer-events-none absolute start-4 text-muted">
        <Icon name="search" size={18} />
      </span>
      <input
        ref={inputRef}
        autoFocus
        type="search"
        aria-label={t("bookmarks_search_label")}
        maxLength={QUERY_LIMITS.MAX_QUERY_CHARS}
        placeholder={t("bookmarks_search_placeholder")}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "ArrowDown" || event.key === "Enter") {
            event.preventDefault();
            onBrowse(event.key === "Enter");
          } else if (event.key === "Escape") onQuery("");
        }}
        className={`h-12 w-full rounded-xl border border-line bg-raised pe-4 ps-11 text-lead text-ink placeholder:text-faint focus:bg-surface ${FOCUS}`}
      />
      {!query && (
        <span className="pointer-events-none absolute end-4 hidden text-caption text-faint lg:block">
          {t("bookmarks_search_hint")}
        </span>
      )}
    </div>
  );
}
