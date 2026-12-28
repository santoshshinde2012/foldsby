import { useState, type JSX } from "react";
import { Button } from "../components/ui/Button";
import { FOCUS } from "../bookmarks/components";
import { t, tp } from "../i18n";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import type { DuplicatePlan } from "./deletion";
import { MoveImpactWarning } from "./MoveImpactWarning";
import { duplicateKeepIds, emptiedByMove } from "./bulk-triage";
import type { ManagerFolder } from "../lib/bookmarks/manager";

export function BulkActionBar({
  selection,
  busy,
  folders,
  onMove,
  onTag,
  onDelete,
  onClear,
}: {
  selection: readonly ManagerBookmark[];
  busy: boolean;
  folders: readonly ManagerFolder[];
  onMove: (destination: ManagerFolder, approvedEmpty: readonly ManagerFolder[]) => void;
  onTag: (tag: string) => void;
  onDelete: () => void;
  onClear: () => void;
}): JSX.Element | null {
  const available = folders.filter((folder) => !folder.unmodifiable && !folder.untitled);
  const [folderId, setFolderId] = useState(available[0]?.id ?? "");
  const [tag, setTag] = useState("");
  const [confirmed, setConfirmed] = useState<readonly ManagerBookmark[]>();
  const [warning, setWarning] = useState<{
    selection: readonly ManagerBookmark[];
    destination: ManagerFolder;
    emptied: ManagerFolder[];
  }>();
  const count = selection.length;
  if (!count) return null;
  const destination = available.find((folder) => folder.id === folderId);
  const pending =
    warning?.selection === selection && warning.destination === destination ? warning : undefined;
  function requestMove() {
    if (!destination) return;
    setConfirmed(undefined);
    const emptied = emptiedByMove(selection, destination.id, folders);
    if (emptied.length) setWarning({ selection, destination, emptied });
    else onMove(destination, []);
  }
  return (
    <div className="sticky bottom-3 z-20 mt-3 space-y-2 rounded-xl border border-line bg-surface/95 p-3 shadow-float backdrop-blur">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-caption font-medium text-ink">{tp("bookmarks_bulk_selected", count)}</p>
        <select
          aria-label={t("bookmarks_bulk_move")}
          className={`min-w-[10rem] max-w-full flex-1 rounded-lg border border-line bg-chip px-2 py-1 text-caption ${FOCUS}`}
          value={folderId}
          disabled={busy}
          onChange={(event) => {
            setWarning(undefined);
            setFolderId(event.target.value);
          }}
        >
          {available.map((folder) => (
            <option key={folder.id} value={folder.id}>
              {folder.path}
            </option>
          ))}
        </select>
        {!pending && (
          <Button size="sm" disabled={busy || !destination} onClick={requestMove}>
            {t("bookmarks_bulk_move")}
          </Button>
        )}
      </div>
      {pending ? (
        <>
          <MoveImpactWarning folders={pending.emptied} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setWarning(undefined)}>
              {t("bookmarks_backup_cancel")}
            </Button>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => {
                setWarning(undefined);
                onMove(pending.destination, pending.emptied);
              }}
            >
              {t("bookmarks_bulk_confirm_move")}
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label={t("bookmarks_bulk_tag")}
            className={`h-8 min-w-[12rem] flex-1 basis-full rounded-lg border border-line bg-chip px-2 text-caption sm:basis-auto ${FOCUS}`}
            value={tag}
            onChange={(event) => setTag(event.target.value)}
            placeholder={t("bookmarks_tags_placeholder")}
          />
          <Button size="sm" disabled={busy || !tag.trim()} onClick={() => onTag(tag.trim())}>
            {t("bookmarks_bulk_tag")}
          </Button>
          {confirmed === selection ? (
            <>
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() => {
                  setConfirmed(undefined);
                  onDelete();
                }}
              >
                {t("bookmarks_delete_confirm")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmed(undefined)}>
                {t("bookmarks_backup_cancel")}
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() => setConfirmed(selection)}
            >
              {t("bookmarks_bulk_delete")}
            </Button>
          )}
          <Button size="sm" variant="ghost" disabled={busy} onClick={onClear}>
            {t("bookmarks_bulk_clear")}
          </Button>
        </div>
      )}
    </div>
  );
}

export interface DuplicatePreview {
  groups: readonly { members: readonly ManagerBookmark[] }[];
  plan: DuplicatePlan;
}

// A strategy is a proposal. Its checkmarks and deletion count must both
// refer to the same set of reviewed groups, even when Chrome syncs.
export function DuplicateActions({
  groups,
  folders,
  busy,
  proposal,
  onPreview,
  onDelete,
}: {
  groups: DuplicatePreview["groups"];
  folders: readonly ManagerFolder[];
  busy: boolean;
  proposal: DuplicatePreview | undefined;
  onPreview: (proposal?: DuplicatePreview) => void;
  onDelete: (plan: DuplicatePlan) => void;
}) {
  function choose(mode: "oldest" | "organized") {
    onPreview({ groups, plan: duplicateKeepIds(groups, mode, folders) });
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {proposal ? (
        <>
          <p className="text-caption font-medium text-ink">
            {tp("bookmarks_bulk_selected", proposal.plan.remove.length)}
          </p>
          <Button
            size="sm"
            variant="danger"
            disabled={busy}
            onClick={() => {
              onPreview();
              onDelete(proposal.plan);
            }}
          >
            {t("bookmarks_delete_confirm")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onPreview()}>
            {t("bookmarks_backup_cancel")}
          </Button>
        </>
      ) : (
        <>
          <Button size="sm" disabled={busy} onClick={() => choose("oldest")}>
            {t("bookmarks_dupes_keep_oldest")}
          </Button>
          <Button size="sm" disabled={busy} onClick={() => choose("organized")}>
            {t("bookmarks_dupes_keep_organized")}
          </Button>
        </>
      )}
    </div>
  );
}
