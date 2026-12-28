import { useRef, useState, type JSX } from "react";
import { Button } from "../components/ui/Button";
import { t } from "../i18n";
import { backupFilename, exportBackup, importBackup } from "../lib/bookmarks/backup";

export function BackupPanel({ onChange }: { onChange: () => void }): JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  async function download() {
    setBusy(true);
    setError("");
    setDone("");
    try {
      const backup = await exportBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = backupFilename(backup.exportedAt);
      link.click();
      URL.revokeObjectURL(url);
      setDone(t("bookmarks_backup_exported"));
    } catch {
      setError(t("bookmarks_backup_failed"));
    } finally {
      setBusy(false);
    }
  }
  async function upload(file: File) {
    setBusy(true);
    setError("");
    setDone("");
    try {
      if (file.size > 2_000_000) throw new Error("too large");
      const raw: unknown = JSON.parse(await file.text());
      await importBackup(raw);
      onChange();
      setDone(t("bookmarks_backup_imported"));
    } catch {
      setError(t("bookmarks_backup_invalid"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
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
            if (file) void upload(file);
          }}
        />
      </div>
      {error && (
        <p role="alert" className="text-caption text-danger-ink">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="text-caption text-muted">
          {done}
        </p>
      )}
    </div>
  );
}
