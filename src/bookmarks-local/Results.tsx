import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { FOCUS } from "../bookmarks/components";
import { Icon } from "../components/icons";
import { Button, IconButton } from "../components/ui/Button";
import { formatDateTime, t } from "../i18n";
import { bookmarkDisplayTitle, isWebUrl as supportsNote } from "../lib/bookmarks/knowledge";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { unopenableReason, QUERY_LIMITS } from "../lib/bookmarks/search";
import type { FilingRecommendation } from "./assistant";
import { BookmarkLink, type ReviewTarget } from "./BookmarkDialog";
import type { LibraryData } from "./library-data";
import { topicKey } from "../lib/bookmarks/topic-catalog";
import { canFileIn } from "./moves";

export interface ResultGroup {
  key: string;
  members: ManagerBookmark[];
  proposal?: FilingRecommendation;
}

const DEFAULT_ROW = 92;
const WINDOW_THRESHOLD = 80;

export function Results({
  data,
  groups,
  canMove,
  pendingId,
  onReview,
  selected,
  selectionLocked,
  onToggle,
  focusedId,
  resetKey,
}: {
  data: LibraryData;
  groups: ResultGroup[];
  canMove: boolean;
  pendingId: string | undefined;
  onReview: (review: ReviewTarget) => void;
  selected?: ReadonlySet<string>;
  selectionLocked?: boolean;
  onToggle?: (id: string) => void;
  focusedId?: string | null;
  resetKey?: string;
}): JSX.Element {
  const folders = useMemo(() => new Map(data.folders.map((f) => [f.id, f])), [data.folders]);
  const paused = useMemo(() => new Set(data.paused.map((n) => n.bookmarkId)), [data.paused]);
  const windowed = groups.length > WINDOW_THRESHOLD;
  const scroller = useRef<HTMLDivElement>(null);
  const heights = useRef(new Map<string, number>());
  const [range, setRange] = useState({ start: 0, end: Math.min(groups.length, WINDOW_THRESHOLD) });
  const [, bump] = useState(0);

  const heightOf = (index: number) => heights.current.get(groups[index]?.key ?? "") ?? DEFAULT_ROW;
  const offsetOf = (index: number) => {
    let offset = 0;
    for (let i = 0; i < index; i++) offset += heightOf(i);
    return offset;
  };
  const totalHeight = () => offsetOf(groups.length);

  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = 0;
    heights.current.clear();
    setRange({
      start: 0,
      end: Math.min(groups.length, windowed ? WINDOW_THRESHOLD : groups.length),
    });
  }, [resetKey, groups.length, windowed]);
  useEffect(() => {
    if (!focusedId) return;
    document
      .querySelector(`[data-bookmark-id="${CSS.escape(focusedId)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [focusedId]);

  useEffect(() => {
    if (!windowed) {
      setRange({ start: 0, end: groups.length });
      return;
    }
    const node = scroller.current;
    if (!node) return;
    const rowHeight = (index: number) =>
      heights.current.get(groups[index]?.key ?? "") ?? DEFAULT_ROW;
    const update = () => {
      const top = node.scrollTop;
      let start = 0;
      let walked = 0;
      while (start < groups.length && walked + rowHeight(start) < top) {
        walked += rowHeight(start);
        start += 1;
      }
      start = Math.max(0, start - 8);
      let end = start;
      let visible = 0;
      const budget = node.clientHeight + 16 * DEFAULT_ROW;
      while (end < groups.length && visible < budget) {
        visible += rowHeight(end);
        end += 1;
      }
      setRange({ start, end: Math.min(groups.length, end + 8) });
    };
    update();
    node.addEventListener("scroll", update);
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => {
      node.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [groups, windowed]);

  const visible = windowed ? groups.slice(range.start, range.end) : groups;
  const topPad = windowed ? offsetOf(range.start) : 0;
  const bottomPad = windowed ? Math.max(0, totalHeight() - offsetOf(range.end)) : 0;

  return (
    <div ref={scroller} className={windowed ? "max-h-[70vh] overflow-y-auto" : undefined}>
      <ul className="divide-y divide-line">
        {windowed && range.start > 0 && <li aria-hidden="true" style={{ height: topPad }} />}
        {visible.map(({ key, members, proposal }) => (
          <li
            key={key}
            className="py-1"
            ref={(node) => {
              if (!node) return;
              const observer = new ResizeObserver(() => {
                const next = node.getBoundingClientRect().height;
                if (next > 0 && heights.current.get(key) !== next) {
                  heights.current.set(key, next);
                  bump((value) => value + 1);
                }
              });
              observer.observe(node);
              heights.current.set(key, node.getBoundingClientRect().height || DEFAULT_ROW);
              return () => observer.disconnect();
            }}
          >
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
              const focused = focusedId === bookmark.id;
              const tags = new Set(bookmark.tags?.map(topicKey));
              const topics = (bookmark.topicNames ?? bookmark.suggestedKeywords ?? []).filter(
                (name) => !tags.has(topicKey(name)),
              );
              return (
                <article
                  key={bookmark.id}
                  aria-label={bookmarkDisplayTitle(bookmark)}
                  data-bookmark-id={bookmark.id}
                  tabIndex={focused ? 0 : -1}
                  className={`group rounded-lg px-1.5 py-2.5 transition-colors hover:bg-raised focus-within:bg-raised sm:px-3 sm:py-3 ${
                    focused ? "bg-control ring-2 ring-accent" : ""
                  }`}
                >
                  <div className="flex items-start gap-x-2 gap-y-1 max-md:flex-wrap md:items-center lg:gap-x-3">
                    {onToggle && (
                      <input
                        type="checkbox"
                        className={`h-4 w-4 shrink-0 accent-link max-md:mt-2 ${FOCUS}`}
                        disabled={!editable || selectionLocked}
                        checked={!!editable && !!selected?.has(bookmark.id)}
                        aria-label={t("bookmarks_select_row", {
                          title: bookmarkDisplayTitle(bookmark),
                        })}
                        onChange={() => onToggle(bookmark.id)}
                      />
                    )}
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-tint text-body font-semibold text-tint-ink"
                    >
                      {Array.from(bookmark.host || bookmark.title)[0]?.toUpperCase() || (
                        <Icon name="bookmark" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1 text-lead">
                      <BookmarkLink bookmark={bookmark} />
                      {reason && <p className="mt-1 text-caption text-warn-ink">{reason}</p>}
                      <div className="mt-1 flex min-w-0 items-center gap-1.5 text-caption text-faint sm:gap-2">
                        {bookmark.host && (
                          <span
                            dir="ltr"
                            className="min-w-0 max-w-[45%] truncate"
                            title={bookmark.host}
                          >
                            {bookmark.host}
                          </span>
                        )}
                        {bookmark.host && (
                          <span aria-hidden="true" className="shrink-0">
                            ·
                          </span>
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
                      {(!!bookmark.tags?.length || topics.length > 0) && (
                        <p className="mt-1 flex flex-wrap gap-1 text-caption text-muted">
                          {topics.slice(0, 3).map((name) => (
                            <span
                              dir="auto"
                              key={"topic-" + name}
                              title={t(bookmark.topicNames ? "topics_matched" : "topics_inferred")}
                              className={`min-w-0 max-w-full truncate rounded-md px-1.5 py-0.5 ${bookmark.topicNames ? "bg-accent-soft text-accent-text" : "bg-raised text-muted"}`}
                            >
                              {name}
                            </span>
                          ))}
                          {bookmark.tags?.map((item) => (
                            <span
                              dir="auto"
                              key={"tag-" + item}
                              className="max-w-full truncate rounded-md bg-chip px-1.5 py-0.5 text-ink"
                            >
                              {item}
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                    {bookmark.dateAdded > 0 && (
                      <span className="hidden shrink-0 text-caption tabular-nums text-faint lg:block">
                        {formatDateTime(bookmark.dateAdded, "date")}
                      </span>
                    )}
                    <div className="flex shrink-0 gap-0.5 max-md:basis-full max-md:justify-end">
                      {!reason && (
                        <span className="hidden sm:inline-flex">
                          <IconButton
                            size="sm"
                            aria-label={t("bookmarks_local_related")}
                            title={t("bookmarks_local_related")}
                            onClick={() => onReview({ bookmark, kind: "related" })}
                          >
                            <Icon name="link" />
                          </IconButton>
                        </span>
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
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-haspopup="dialog"
                          aria-label={t("topics_link") + " · " + t("bookmarks_tags")}
                          title={t("topics_link")}
                          className="!px-1.5"
                          leadingIcon={
                            <Icon
                              name="sparkles"
                              className={
                                bookmark.tags?.length || bookmark.topicNames?.length
                                  ? "text-link"
                                  : ""
                              }
                            />
                          }
                          onClick={() => onReview({ bookmark, kind: "tags" })}
                        >
                          <span className="hidden max-w-40 truncate xl:inline">
                            {t("topics_link")}
                          </span>
                        </Button>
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
          <li aria-hidden="true" style={{ height: bottomPad }} />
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
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "ArrowDown" || event.key === "Enter") {
            event.preventDefault();
            onBrowse(event.key === "Enter");
          } else if (event.key === "Escape") onQuery("");
        }}
        className={`h-12 w-full rounded-xl border border-line-strong bg-surface pe-4 ps-11 text-lead text-ink placeholder:text-faint focus:border-accent focus-visible:!outline-offset-0 focus-visible:!outline-accent/25 ${FOCUS}`}
      />
      {!query && (
        <span className="pointer-events-none absolute end-4 hidden max-w-[44%] truncate text-caption text-faint lg:block">
          {t("bookmarks_search_hint")}
        </span>
      )}
    </div>
  );
}
