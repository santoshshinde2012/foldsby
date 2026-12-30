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
import { matchPattern } from "./search-highlight";
import { BookmarkLink, MatchedText, type ReviewTarget } from "./BookmarkDialog";
import type { LibraryData } from "./library-data";
import { topicKey } from "../lib/bookmarks/topic-catalog";
import { canFileIn } from "./moves";

export interface ResultGroup {
  key: string;
  members: ManagerBookmark[];
  proposal?: FilingRecommendation;
}

// Stable, on-device monograms keep sites distinguishable without asking a
// favicon service which pages the user has bookmarked.
const tones = [
  "bg-chart-violet/10 text-accent-text",
  "bg-chart-teal/10 text-success-ink",
  "bg-chart-coral/10 text-warn-ink",
  "bg-chart-sky/10 text-ink",
  "bg-raised text-muted",
] as const;
function siteTone(host: string) {
  let seed = 0;
  for (const letter of host) seed = (seed * 31 + letter.charCodeAt(0)) >>> 0;
  return tones[seed % tones.length];
}
// Collapse repeated display hints only. The complete keywords remain in
// the local index and in Bookmark context, including singular aliases.
function visibleTopics(bookmark: ManagerBookmark) {
  const labels = new Set(bookmark.tags?.map(topicKey));
  if (bookmark.topicNames) return bookmark.topicNames.filter((name) => !labels.has(topicKey(name)));
  const hints = bookmark.suggestedKeywords ?? [];
  labels.add(topicKey(bookmark.folderName));
  const known = new Set([...labels, ...hints.map(topicKey)]);
  return hints.filter((name) => {
    const key = topicKey(name);
    return (
      !labels.has(key) &&
      !known.has(key + "s") &&
      !(key.endsWith("s") && labels.has(key.slice(0, -1)))
    );
  });
}

const DEFAULT_ROW = 82;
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
  query,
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
  query: string;
}): JSX.Element {
  const pattern = useMemo(() => matchPattern(query), [query]);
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
    const row = scroller.current?.querySelector(`[data-bookmark-id="${CSS.escape(focusedId)}"]`);
    if (row && !row.contains(document.activeElement)) row.scrollIntoView({ block: "nearest" });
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

  // One observer per rendered window. React 18 does not call cleanup
  // functions returned from ref callbacks, so release observations here.
  useEffect(() => {
    const viewport = scroller.current;
    if (!windowed || !viewport) return;
    const observer = new ResizeObserver((entries) => {
      let changed = false;
      for (const entry of entries) {
        const key = entry.target.getAttribute("data-measure-key");
        const next = entry.target.getBoundingClientRect().height;
        if (key !== null && next > 0 && heights.current.get(key) !== next) {
          heights.current.set(key, next);
          changed = true;
        }
      }
      if (changed) bump((n) => n + 1);
    });
    for (const node of viewport.querySelectorAll("[data-measure-key]")) observer.observe(node);
    return () => observer.disconnect();
  }, [groups, range.start, range.end, windowed]);
  const visible = windowed ? groups.slice(range.start, range.end) : groups;
  const topPad = windowed ? offsetOf(range.start) : 0;
  const bottomPad = windowed ? Math.max(0, totalHeight() - offsetOf(range.end)) : 0;

  return (
    <div ref={scroller} className={windowed ? "max-h-[70vh] overflow-y-auto" : undefined}>
      <ul className="divide-y divide-line">
        {windowed && range.start > 0 && <li aria-hidden="true" style={{ height: topPad }} />}
        {visible.map(({ key, members, proposal }) => (
          <li key={key} className="py-0.5" data-measure-key={windowed ? key : undefined}>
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
              const topics = visibleTopics(bookmark);
              return (
                <article
                  key={bookmark.id}
                  aria-label={bookmarkDisplayTitle(bookmark)}
                  data-bookmark-id={bookmark.id}
                  tabIndex={focused ? 0 : -1}
                  className={`group rounded-xl px-1 py-3 transition-colors hover:bg-canvas focus-within:bg-canvas sm:px-3 sm:py-3.5 ${
                    selected?.has(bookmark.id) ? "bg-accent-soft" : focused ? "bg-raised" : ""
                  }`}
                >
                  <div className="flex items-start flex-wrap gap-x-2.5 gap-y-1 md:items-center lg:gap-x-4">
                    <div className="relative grid size-8 shrink-0 place-items-center md:size-10">
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 grid place-items-center rounded-xl text-lead font-semibold ${siteTone(bookmark.host)} ${editable && onToggle ? (selected?.size ? "opacity-0" : "group-hover:opacity-0 group-focus-within:opacity-0") : ""}`}
                      >
                        {Array.from(bookmark.host || bookmark.title)[0]?.toUpperCase() || (
                          <Icon name="bookmark" />
                        )}
                      </span>
                      {onToggle && (
                        <input
                          type="checkbox"
                          className={`site-select relative size-5 shrink-0 cursor-pointer rounded-md accent-link disabled:cursor-default ${FOCUS} ${!editable ? "opacity-0" : selected?.size ? "" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100"}`}
                          disabled={!editable || selectionLocked}
                          checked={!!editable && !!selected?.has(bookmark.id)}
                          title={t("bookmarks_select_row", {
                            title: bookmarkDisplayTitle(bookmark),
                          })}
                          aria-label={t("bookmarks_select_row", {
                            title: bookmarkDisplayTitle(bookmark),
                          })}
                          onChange={() => onToggle(bookmark.id)}
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 text-body sm:text-lead">
                      <BookmarkLink bookmark={bookmark} pattern={pattern} />
                      {reason && <p className="mt-1 text-caption text-warn-ink">{reason}</p>}
                      <div className="mt-1 flex min-w-0 flex-col gap-0.5 text-caption text-faint md:flex-row md:items-center md:gap-2">
                        {bookmark.host && (
                          <span
                            dir="ltr"
                            className="min-w-0 truncate md:max-w-[45%]"
                            title={bookmark.host}
                          >
                            {bookmark.host}
                          </span>
                        )}
                        {bookmark.host && (
                          <span aria-hidden="true" className="hidden shrink-0 md:inline">
                            ·
                          </span>
                        )}
                        <span className="flex min-w-0 items-center gap-1">
                          <Icon name="folder" className="h-3.5 w-3.5 shrink-0" />
                          <span
                            className="truncate md:hidden"
                            dir="auto"
                            title={bookmark.folderPath}
                          >
                            <MatchedText
                              value={bookmark.folderName || bookmark.folderPath}
                              pattern={pattern}
                            />
                          </span>
                          <span
                            className="hidden truncate md:inline"
                            dir="auto"
                            title={bookmark.folderPath}
                          >
                            <MatchedText value={bookmark.folderPath} pattern={pattern} />
                          </span>
                        </span>
                      </div>
                      {bookmark.note && (
                        <p dir="auto" className="mt-1 truncate text-body text-muted">
                          {bookmark.note}
                        </p>
                      )}
                    </div>
                    {(!!bookmark.tags?.length || topics.length > 0) && (
                      <p className="order-last ms-10 flex w-full min-w-0 flex-wrap gap-1.5 text-label text-muted md:ms-[3.125rem] lg:ms-14 xl:order-none xl:ms-0 xl:w-auto xl:max-w-[27%] xl:justify-end">
                        {topics.slice(0, 3).map((name) => (
                          <span
                            dir="auto"
                            key={"topic-" + name}
                            title={t(bookmark.topicNames ? "topics_matched" : "topics_inferred")}
                            className={`min-w-0 max-w-full truncate rounded-md px-2 py-0.5 ${bookmark.topicNames ? "bg-accent-soft text-accent-text" : "bg-raised text-muted"}`}
                          >
                            {name}
                          </span>
                        ))}
                        {bookmark.tags?.map((item) => (
                          <span
                            dir="auto"
                            key={"tag-" + item}
                            className="max-w-full truncate rounded-md bg-accent-soft px-2 py-0.5 text-accent-text"
                          >
                            {item}
                          </span>
                        ))}
                      </p>
                    )}
                    <div
                      className={`flex shrink-0 items-center gap-0.5 ${editable ? "max-md:flex-col" : "max-md:max-w-16 max-md:flex-wrap"}`}
                    >
                      <div
                        className={`relative items-center justify-end md:flex md:min-w-24 ${editable ? "hidden" : "flex flex-wrap"}`}
                      >
                        {bookmark.dateAdded > 0 && (
                          <span className="pointer-events-none absolute inset-0 hidden items-center justify-end truncate pe-2 text-caption tabular-nums text-faint lg:flex [@media(hover:none)]:!hidden lg:group-hover:invisible lg:group-focus-within:invisible">
                            {formatDateTime(bookmark.dateAdded, "date")}
                          </span>
                        )}
                        <div className="flex flex-wrap gap-0.5 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 [@media(hover:none)]:!opacity-100">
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
                        </div>
                      </div>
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
                        ></Button>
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
                              noteAvailable: supportsNote(bookmark.url) && !paused.has(bookmark.id),
                              moveAvailable: !proposal,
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
  guarded,
  describedBy,
  query,
  onQuery,
  onBrowse,
}: {
  inputRef: RefObject<HTMLInputElement>;
  guarded: boolean;
  describedBy: string | undefined;
  query: string;
  onQuery: (value: string) => void;
  onBrowse: (open: boolean) => void;
}): JSX.Element {
  return (
    <div className="relative flex min-w-0 flex-1 items-center">
      <span className="pointer-events-none absolute start-4 text-faint">
        <Icon name="search" size={18} />
      </span>
      <input
        ref={inputRef}
        aria-describedby={describedBy}
        readOnly={guarded}
        autoFocus
        aria-keyshortcuts="/ Control+k Meta+k"
        type="search"
        aria-label={t("bookmarks_search_label")}
        maxLength={QUERY_LIMITS.MAX_QUERY_CHARS}
        placeholder={t("bookmarks_search_placeholder")}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.defaultPrevented || guarded || event.nativeEvent.isComposing) return;
          if (event.key === "ArrowDown" || event.key === "Enter") {
            event.preventDefault();
            onBrowse(event.key === "Enter");
          } else if (event.key === "Escape") onQuery("");
        }}
        className={`h-11 w-full min-w-0 rounded-xl border border-line-strong bg-surface pe-4 ps-11 text-body text-ink shadow-sm placeholder:text-faint focus:border-accent/70 focus-visible:!outline-offset-0 focus-visible:!outline-accent/15 md:h-12 md:text-lead ${FOCUS}`}
      />
      {!query && (
        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute end-3 hidden min-w-6 rounded-md border border-line bg-canvas px-1.5 py-0.5 text-center font-sans text-caption text-faint md:block"
        >
          /
        </kbd>
      )}
    </div>
  );
}
