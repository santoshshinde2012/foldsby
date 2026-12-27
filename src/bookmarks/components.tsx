import { type JSX, type ReactNode } from "react";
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
  return (
    <nav aria-label={t("bookmarks_folders_nav_label")} className="space-y-0.5">
      <RailItem
        icon={<Icons.stack />}
        label={t("bookmarks_all_bookmarks")}
        count={total}
        depth={0}
        active={selectedId === null}
        onClick={() => onSelect(null)}
      />
      {folders.map((f) => (
        <RailItem
          key={f.id}
          icon={<Icons.folder />}
          label={f.name}
          count={f.totalCount}
          depth={f.depth}
          active={selectedId === f.id}
          onClick={() => onSelect(f.id)}
        />
      ))}
    </nav>
  );
}

function RailItem({
  icon,
  label,
  count,
  depth,
  active,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  count: number;
  depth: number;
  active: boolean;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      // The tree indents from the START edge — the right one in Arabic.
      style={{ paddingInlineStart: `${SPACE["2.5"] + depth * SPACE["3.5"]}px` }}
      // The selected row is the accent's wash with its text step on it — the
      // same "where you are" the settings rail draws. It was an indigo `/12`
      // tint, an opacity step Tailwind never generates, so the active folder
      // painted no background at all.
      className={
        `group flex w-full items-center gap-2 rounded-lg py-1.5 pe-2 text-start text-body transition-colors ${FOCUS} ` +
        (active
          ? "bg-accent-soft font-medium text-accent-text"
          : "text-muted hover:bg-surface hover:text-ink")
      }
    >
      <span className={active ? "text-accent-text" : "text-faint group-hover:text-muted"}>
        {icon}
      </span>
      {/* A folder's name is the user's, in whatever language they wrote it. */}
      <span dir="auto" className={`min-w-0 flex-1 truncate ${ALIGN_WITH_ROW}`}>
        {label}
      </span>
      <span className="text-micro tabular-nums text-faint">{formatNumber(count)}</span>
    </button>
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
