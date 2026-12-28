import { useState, type JSX } from "react";
import { Button } from "../components/ui/Button";
import { FOCUS } from "../bookmarks/components";
import { t, tp } from "../i18n";
import type { ManagerFolder } from "../lib/bookmarks/manager";

export function BulkActionBar({
  count,
  folders,
  onMove,
  onTag,
  onDelete,
  onClear,
}: {
  count: number;
  folders: readonly ManagerFolder[];
  onMove: (folderId: string) => void;
  onTag: (tag: string) => void;
  onDelete: () => void;
  onClear: () => void;
}): JSX.Element | null {
  const [folderId, setFolderId] = useState(folders[0]?.id ?? "");
  const [tag, setTag] = useState("");
  if (!count) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-raised p-3">
      <p className="text-caption font-medium">{tp("bookmarks_bulk_selected", count)}</p>
      <select
        aria-label={t("bookmarks_bulk_move")}
        className={`rounded-lg border border-line bg-surface px-2 py-1 text-caption ${FOCUS}`}
        value={folderId}
        onChange={(event) => setFolderId(event.target.value)}
      >
        {folders.map((folder) => (
          <option key={folder.id} value={folder.id}>
            {folder.path}
          </option>
        ))}
      </select>
      <Button size="sm" disabled={!folderId} onClick={() => onMove(folderId)}>
        {t("bookmarks_bulk_move")}
      </Button>
      <input
        aria-label={t("bookmarks_bulk_tag")}
        className={`h-8 rounded-lg border border-line bg-surface px-2 text-caption ${FOCUS}`}
        value={tag}
        onChange={(event) => setTag(event.target.value)}
        placeholder={t("bookmarks_tags_placeholder")}
      />
      <Button size="sm" disabled={!tag.trim()} onClick={() => onTag(tag.trim())}>
        {t("bookmarks_bulk_tag")}
      </Button>
      <Button size="sm" variant="danger" onClick={onDelete}>
        {t("bookmarks_bulk_delete")}
      </Button>
      <Button size="sm" variant="ghost" onClick={onClear}>
        {t("bookmarks_bulk_clear")}
      </Button>
    </div>
  );
}
