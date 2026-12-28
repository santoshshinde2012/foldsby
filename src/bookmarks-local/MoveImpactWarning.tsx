import { formatNumber, t } from "../i18n";
import type { ManagerFolder } from "../lib/bookmarks/manager";

export function MoveImpactWarning({ folders }: { folders: readonly ManagerFolder[] }) {
  return (
    <div role="alert" className="rounded-lg bg-warn-soft p-3 text-caption text-warn-ink">
      <p className="font-medium">
        {t("bookmarks_bulk_empty")} · {formatNumber(folders.length)}
      </p>
      <ul className="mt-1 max-h-24 overflow-y-auto">
        {folders.map((folder) => (
          <li key={folder.id} className="break-words">
            <bdi>{folder.path}</bdi>
          </li>
        ))}
      </ul>
    </div>
  );
}
