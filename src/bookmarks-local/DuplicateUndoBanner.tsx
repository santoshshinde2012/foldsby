import type { JSX } from "react";
import { Button } from "../components/ui/Button";
import { t } from "../i18n";

export function DuplicateUndoBanner({
  message,
  onUndo,
  busy,
}: {
  message: string;
  onUndo: () => void;
  busy: boolean;
}): JSX.Element {
  return (
    <div
      role="status"
      className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-raised p-3"
    >
      <p className="min-w-0 flex-auto text-body">{message}</p>
      <Button size="sm" disabled={busy} onClick={onUndo}>
        {t("bookmarks_toast_undo")}
      </Button>
    </div>
  );
}
