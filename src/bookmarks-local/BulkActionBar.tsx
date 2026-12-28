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
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!count) return null;
  return (
    <div className="sticky bottom-3 z-20 mt-3 space-y-2 rounded-xl border border-line bg-surface/95 p-3 shadow-float backdrop-blur">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-caption font-medium text-ink">{tp("bookmarks_bulk_selected", count)}</p>
        <select
          aria-label={t("bookmarks_bulk_move")}
          className={`min-w-[10rem] max-w-full flex-1 rounded-lg border border-line bg-chip px-2 py-1 text-caption ${FOCUS}`}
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
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label={t("bookmarks_bulk_tag")}
          className={`h-8 min-w-[12rem] flex-1 basis-full rounded-lg border border-line bg-chip px-2 text-caption sm:basis-auto ${FOCUS}`}
          value={tag}
          onChange={(event) => setTag(event.target.value)}
          placeholder={t("bookmarks_tags_placeholder")}
        />
        <Button size="sm" disabled={!tag.trim()} onClick={() => onTag(tag.trim())}>
          {t("bookmarks_bulk_tag")}
        </Button>
        {confirmDelete ? (
          <>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                setConfirmDelete(false);
                onDelete();
              }}
            >
              {t("bookmarks_delete_confirm")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
              {t("bookmarks_backup_cancel")}
            </Button>
          </>
        ) : (
          <Button size="sm" variant="danger" onClick={() => setConfirmDelete(true)}>
            {t("bookmarks_bulk_delete")}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onClear}>
          {t("bookmarks_bulk_clear")}
        </Button>
      </div>
    </div>
  );
}
