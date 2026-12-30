import { type JSX, useState, useMemo } from "react";
import { formatNumber, t } from "@/i18n";
import type { ManagerFolder } from "../lib/bookmarks/manager";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/icons";
import { SPACE } from "../tokens/scale";
import type { IconName } from "../ui/icons";

export const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * For a one-line name of the user's (a bookmark title, a folder) that fills
 * its row: laid out in ITS direction (`dir="auto"`), aligned to the ROW's.
 *
 * `dir="auto"` also flips what `text-align: start` means, so on the Arabic
 * page an English folder name sat at the far left of its row, away from the
 * folder icon on the right, while Arabic names sat beside theirs; bookmark
 * titles did the same beside a right-aligned host line. `-webkit-match-parent`
 * (Chrome's spelling of `match-parent`, which it does not accept unprefixed)
 * resolves `start` against the row instead. A name too long for the row still
 * overflows from its own start, so the ellipsis stays at the end of the words.
 */
export const ALIGN_WITH_ROW = "[text-align:-webkit-match-parent]";

// ---- Icons -----------------------------------------------------------------
//
// Named from the shared set (ui/icons.ts). This file used to carry its own
// factory and thirteen glyphs, three of which had drifted from the product's:
// a search circle one unit smaller, a trash whose can started at a different
// y, and a pencil missing its closing stroke.

const I =
  (name: IconName) =>
  ({ className }: { className?: string }): JSX.Element => (
    <Icon name={name} size={16} className={className ?? "h-4 w-4"} />
  );

export const Icons = {
  search: I("search"),
  folder: I("folder"),
  stack: I("list"),
  edit: I("rewrite"),
  trash: I("trash"),
  move: I("folder-move"),
  spark: I("sparkle"),
  check: I("check"),
  x: I("x"),
  plus: I("plus"),
  chevron: I("chevron-right"),
  bookmark: I("bookmark"),
  /** The date expression a query was read as ("last month" → 1–31 Aug). */
  clock: I("clock"),
};

// ---- Folder rail -----------------------------------------------------------

export function FolderRail({
  folders,
  total,
  selectedId,
  onSelect,
}: {
  folders: readonly ManagerFolder[];
  total: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}): JSX.Element {
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const filter = query.trim().toLocaleLowerCase();
  const branches = useMemo(() => new Set(folders.map((f) => f.parentId)), [folders]);
  // Chrome's tree projection is in pre-order. Skip descendants until the
  // next sibling, and search the full paths even inside closed branches.
  const visible = useMemo(() => {
    let hiddenAt = Infinity;
    return folders.filter((f) => {
      if (filter) return f.path.toLocaleLowerCase().includes(filter);
      if (f.depth > hiddenAt) return false;
      hiddenAt = closed.has(f.id) ? f.depth : Infinity;
      return true;
    });
  }, [folders, closed, filter]);
  const pick = (id: string | null) => {
    setQuery("");
    if (id && filter) {
      const next = new Set(closed);
      const parents = new Map(folders.map((f) => [f.id, f.parentId]));
      let parent = parents.get(id);
      while (parent) {
        next.delete(parent);
        parent = parents.get(parent);
      }
      setClosed(next);
    }
    onSelect(id);
  };
  return (
    <nav
      aria-label={t("bookmarks_folders_nav_label")}
      className="flex min-h-0 flex-1 flex-col gap-1.5"
    >
      {(folders.length > 12 || query) && (
        <label className="relative mx-1 mb-1 flex items-center text-faint">
          <Icon name="search" size={15} className="absolute start-2.5" />
          <input
            type="text"
            aria-label={t("folders_filter")}
            placeholder={t("folders_filter")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-9 w-full rounded-lg border border-line ps-8 pe-2 text-caption"
          />
        </label>
      )}
      <div className="min-h-0 space-y-0.5 overflow-y-auto px-1 py-1">
        <RailItem
          label={t("bookmarks_all_bookmarks")}
          count={total}
          active={selectedId === null}
          onClick={() => pick(null)}
        />
        {visible.map((f) => (
          <RailItem
            key={f.id}
            label={f.name}
            path={f.path}
            count={f.totalCount}
            active={selectedId === f.id}
            depth={filter ? 0 : f.depth}
            onClick={() => pick(f.id)}
            expanded={!filter && branches.has(f.id) ? !closed.has(f.id) : undefined}
            onExpand={() =>
              setClosed((current) => {
                const next = new Set(current);
                if (next.has(f.id)) next.delete(f.id);
                else next.add(f.id);
                return next;
              })
            }
          />
        ))}
        {filter && !visible.length && (
          <p className="break-words p-2 text-caption text-faint">
            {t("bookmarks_empty_no_match_title", { query })}
          </p>
        )}
      </div>
    </nav>
  );
}

function RailItem({
  label,
  path,
  count,
  depth = 0,
  active,
  onClick,
  expanded,
  onExpand,
}: {
  label: string;
  path?: string;
  count: number;
  depth?: number;
  active: boolean;
  onClick: () => void;
  expanded?: boolean | undefined;
  onExpand?: () => void;
}) {
  const expandLabel = t(expanded ? "library_collapse_folder" : "library_expand_folder");
  return (
    <div
      className={`group flex items-center rounded-lg ${active ? "bg-control font-medium text-ink" : "text-muted hover:bg-control/70 hover:text-ink"}`}
      style={{ paddingInlineStart: Math.min(depth, 5) * SPACE["3.5"] }}
    >
      {expanded !== undefined ? (
        <button
          type="button"
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-faint hover:bg-line"
          title={expandLabel}
          aria-label={expandLabel}
          aria-description={path}
          aria-expanded={expanded}
          onClick={onExpand}
        >
          <Icon
            name="chevron-right"
            size={14}
            className={expanded ? "rotate-90 rtl:-rotate-90" : ""}
          />
        </button>
      ) : path ? (
        <span className="w-6 shrink-0" />
      ) : null}
      <button
        type="button"
        onClick={onClick}
        title={path}
        aria-current={active ? "true" : undefined}
        className={`flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg pe-2.5 text-start text-body ${path ? "" : "ps-3"}`}
      >
        <Icon
          name={path ? "folder" : "bookmark"}
          size={17}
          className={path ? "shrink-0 fill-chart-amber/15 text-chart-amber" : "shrink-0 text-faint"}
        />
        <span dir="auto" className={`min-w-0 flex-1 truncate ${ALIGN_WITH_ROW}`}>
          {label}
        </span>
        <span className="text-micro tabular-nums text-faint">{formatNumber(count)}</span>
      </button>
    </div>
  );
}

/** The tree read failed and there is nothing to show. Distinct from EmptyState:
 *  "no bookmarks match" is an answer, this is the absence of one — the page used
 *  to sit on its loading skeleton forever, which claims the answer is still
 *  coming when nobody is still asking for it. */
export function ErrorState({ onRetry }: { onRetry: () => void }): JSX.Element {
  return (
    <main>
      <div
        role="alert"
        className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-24 text-center"
      >
        {/* The -soft/-ink pair, not a danger `/12` tint — an opacity step
          Tailwind never generates, so the tile had no background under its
          glyph. */}
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-danger-soft text-danger-ink">
          <Icons.bookmark className="h-7 w-7" />
        </span>
        {/* The same headline face and step as the permission gate and the empty
          state (TEXT.display, the brand serif): it was the one headline on
          this page set in an 18px sans. */}
        <h1 className="text-display font-bold tracking-tight text-ink">
          {t("bookmarks_error_title")}
        </h1>
        <p className="text-body leading-relaxed text-muted">{t("bookmarks_error_body")}</p>
        <Button variant="secondary" onClick={onRetry}>
          {t("bookmarks_error_retry")}
        </Button>
      </div>
    </main>
  );
}
