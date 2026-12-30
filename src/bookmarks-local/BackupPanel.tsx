import { useEffect, useRef, useState, type JSX } from "react";
import { BackupMatchError } from "../lib/bookmarks/backup-remap";
import { Icon } from "../components/icons";
import { Button } from "../components/ui/Button";
import { formatDateTime, t } from "../i18n";
import {
  BACKUP_MAX_BYTES,
  backupFilename,
  exportBackup,
  importBackup,
  previewBackup,
  readLastBackupAt,
  recordBackupExport,
} from "../lib/bookmarks/backup";

type Review = Awaited<ReturnType<typeof previewBackup>>;

export function BackupPanel({ onChange }: { onChange: () => void }): JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [confirmImport, setConfirmImport] = useState<Review | null>(null);
  const [lastBackup, setLastBackup] = useState<number | null>(null);
  useEffect(() => {
    void readLastBackupAt().then(setLastBackup, () => setLastBackup(null));
  }, [done]);
  async function download() {
    setBusy(true);
    setError("");
    setDone("");
    setConfirmImport(null);
    try {
      const backup = await exportBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      if (blob.size > BACKUP_MAX_BYTES) throw new Error("too large");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = backupFilename(backup.exportedAt);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      await recordBackupExport(backup.exportedAt);
      setLastBackup(backup.exportedAt);
      setDone(t("bookmarks_backup_exported"));
    } catch {
      setError(t("bookmarks_backup_failed"));
    } finally {
      setBusy(false);
    }
  }
  async function review(file: File) {
    setConfirmImport(null);
    setBusy(true);
    setError("");
    setDone("");
    try {
      if (file.size > BACKUP_MAX_BYTES) throw new Error("too large");
      const raw: unknown = JSON.parse(await file.text());
      setConfirmImport(await previewBackup(raw));
    } catch (cause) {
      setError(
        t(
          cause instanceof BackupMatchError
            ? "bookmarks_backup_unmatched"
            : "bookmarks_backup_invalid",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  async function upload({ backup, resolved }: Review) {
    setBusy(true);
    try {
      await importBackup(backup, resolved);
      onChange();
      setDone(t("bookmarks_backup_imported"));
    } catch (cause) {
      setError(
        t(
          cause instanceof BackupMatchError
            ? "bookmarks_backup_unmatched"
            : "bookmarks_backup_restore_error",
        ),
      );
    } finally {
      setBusy(false);
      setConfirmImport(null);
    }
  }
  return (
    <div className="space-y-2 break-words text-micro leading-relaxed text-muted [&_button]:!h-auto [&_button]:min-h-8 [&_button]:min-w-0 [&_button]:max-w-full [&_button]:!whitespace-normal [&_button]:py-1.5">
      <div className="grid grid-cols-2 gap-2 [&_button]:!px-2">
        <Button size="sm" disabled={busy} onClick={() => void download()}>
          {t("bookmarks_backup_export")}
        </Button>
        <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>
          {t("bookmarks_backup_import")}
        </Button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          aria-label={t("bookmarks_backup_import")}
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void review(file);
          }}
        />
      </div>
      <p className="flex items-start gap-1.5 font-medium">
        <Icon name="clock" size={14} className="mt-0.5 shrink-0" />
        {lastBackup
          ? t("bookmarks_backup_last", { when: formatDateTime(lastBackup, "dateTime") })
          : t("bookmarks_backup_never")}
      </p>
      <p>{t("bookmarks_backup_plain")}</p>
      {confirmImport && (
        <div
          role="alertdialog"
          aria-label={t("bookmarks_backup_confirm")}
          className="space-y-3 rounded-xl border border-warn-ink/20 bg-warn-soft p-3"
        >
          <p className="text-caption text-warn-ink">{t("bookmarks_backup_confirm")}</p>
          {confirmImport.backup.topics && (
            <p className="text-caption text-warn-ink">{t("topics_backup")}</p>
          )}
          <div className="grid gap-2">
            <Button
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() => void upload(confirmImport)}
            >
              {t("bookmarks_backup_confirm_apply")}
            </Button>
            <Button size="sm" disabled={busy} onClick={() => setConfirmImport(null)}>
              {t("bookmarks_backup_cancel")}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft p-2 text-caption text-danger-ink">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="flex items-start gap-1.5 text-caption text-success">
          <Icon name="check" className="mt-0.5 shrink-0" />
          {done}
        </p>
      )}
    </div>
  );
}
