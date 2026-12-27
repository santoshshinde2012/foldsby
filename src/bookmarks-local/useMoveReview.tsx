import { useState } from "react";
import { Icon } from "../components/icons";
import { Button } from "../components/ui/Button";
import { Toast, useToastTimer } from "../components/ui/Toast";
import { t } from "../i18n";
import type { ManagerData } from "../lib/bookmarks/manager";
import { useRecovery } from "./library-data";
import { keepMove, undoMove } from "./moves";

// One recovery journal is shared by the full library and the toolbar popup.
// Both must resolve it before offering another move.
export function useMoveReview(data: ManagerData, refresh: () => void) {
  const [resolving, setResolving] = useState(false);
  const { toast, flash, dismiss } = useToastTimer();
  const { pending, ready, failed, refresh: readRecovery } = useRecovery();
  const onChange = (message?: string) => {
    if (message) flash(message);
    readRecovery();
    refresh();
  };
  async function resolveMove(undo: boolean) {
    if (!pending || resolving) return;
    setResolving(true);
    try {
      if (undo) await undoMove(pending);
      else await keepMove(pending);
      flash(t(undo ? "bookmarks_toast_move_undone" : "components_flash_saved"));
    } catch {
      flash(t(undo ? "bookmarks_toast_undo_failed" : "bookmarks_assistant_failed"), "error");
    } finally {
      setResolving(false);
      onChange();
    }
  }
  const last = pending?.entries[0];
  const moved =
    last &&
    data.bookmarks.some(
      (item) =>
        item.id === last.bookmarkId &&
        item.parentId === last.destinationId &&
        item.url === last.url &&
        item.title === last.title,
    );
  const canMove = ready && !pending && !resolving;
  const recovery = (
    <>
      {failed && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warn-soft p-3 text-body text-warn-ink"
        >
          {t("bookmarks_assistant_failed")}
          <Button size="sm" onClick={readRecovery}>
            {t("bookmarks_error_retry")}
          </Button>
        </div>
      )}
      {last && (
        <section className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-raised p-3">
          <div className="min-w-0 flex-auto text-body">
            <p className="break-words font-semibold" dir="auto">
              {last.title || last.url}
            </p>
            <p className="break-words text-caption text-muted">
              {moved
                ? t("bookmarks_toast_moved_to", { folder: last.folderName })
                : t("bookmarks_undo_recovery_pending")}
            </p>
          </div>
          <Button
            size="sm"
            disabled={resolving || !ready}
            onClick={() => void resolveMove(true)}
            leadingIcon={<Icon name="rotate-ccw" />}
          >
            {t("bookmarks_toast_undo")}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={resolving || !ready}
            onClick={() => void resolveMove(false)}
          >
            {moved ? t("bookmarks_local_keep") : t("components_toast_dismiss")}
          </Button>
        </section>
      )}
    </>
  );
  return {
    recovery,
    canMove,
    onChange,
    pendingId: last?.bookmarkId,
    flash,
    feedback: toast && <Toast {...toast} onDismiss={dismiss} />,
  };
}
