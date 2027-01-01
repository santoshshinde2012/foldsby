import { formatNumber, t } from "../../i18n";
import type { ManagerFolder } from "../../lib/bookmarks/manager";
import type { FolderEdit } from "./refactor-plan";

// A parent rename also changes descendant paths. Count actual writes,
// not the number of paths in the before/after list.
export function FolderChangeSummary({
  folders,
  edits,
  keywords,
}: {
  folders: readonly ManagerFolder[];
  edits: readonly FolderEdit[];
  keywords: number;
}) {
  const originals = new Map(folders.map((folder) => [folder.id, folder]));
  let names = 0,
    moves = 0;
  for (const edit of edits) {
    const before = originals.get(edit.id)!;
    if (edit.name !== (before.untitled ? "" : before.name)) names++;
    if (edit.parentId !== before.parentId) moves++;
  }
  const stats = [
    [t("organize_renames"), names],
    [t("organize_moves"), moves],
    [t("organize_contexts"), keywords],
  ] as const;
  return (
    <dl className="mb-3 grid grid-cols-3 gap-2">
      {stats.map(([label, count]) => (
        <div
          key={label}
          className="flex min-w-0 flex-col-reverse justify-end gap-1 rounded-xl border border-line bg-canvas p-2.5 sm:px-4 sm:py-3"
        >
          <dt className="break-words text-caption font-medium leading-snug text-muted">{label}</dt>
          <dd
            className={
              "text-heading font-semibold tabular-nums leading-none " +
              (count ? "text-accent-text" : "text-muted")
            }
          >
            {formatNumber(count)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
