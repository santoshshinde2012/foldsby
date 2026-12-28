import { useEffect, useState, type JSX } from "react";
import { Button } from "../components/ui/Button";
import { FOCUS } from "../bookmarks/components";
import { t } from "../i18n";
import { isWebUrl, setBookmarkKnowledge } from "../lib/bookmarks/knowledge";
import { setBookmarkTags } from "../lib/bookmarks/tags";
import type { ManagerData } from "../lib/bookmarks/manager";
import { recentSave, SAVE_KEY } from "./suggestions/session";

export function SaveCapture({
  data,
  onChange,
}: {
  data: ManagerData;
  onChange: () => void;
}): JSX.Element | null {
  const [bookmarkId, setBookmarkId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const read = () => {
      void recentSave().then((value) => setBookmarkId(value?.id ?? null));
    };
    chrome.storage.session.onChanged.addListener((changes) => {
      if (changes[SAVE_KEY]) read();
    });
    read();
    return () => undefined;
  }, []);
  const bookmark = data.bookmarks.find((item) => item.id === bookmarkId);
  if (!bookmark || !isWebUrl(bookmark.url)) return null;
  async function save() {
    if (!bookmark || busy) return;
    setBusy(true);
    try {
      if (note.trim()) await setBookmarkKnowledge(bookmark.id, bookmark.url, note.trim());
      if (tags.trim())
        await setBookmarkTags(
          bookmark.id,
          bookmark.url,
          tags.split(",").map((item) => item.trim()),
        );
      setSaved(true);
      onChange();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label={t("bookmarks_save_capture")} className="space-y-2">
      <p className="text-caption font-medium text-ink">{t("bookmarks_save_capture")}</p>
      <input
        aria-label={t("bookmarks_save_note")}
        className={`w-full rounded-xl border border-line bg-surface p-2 text-body ${FOCUS}`}
        value={note}
        maxLength={1200}
        placeholder={t("bookmarks_save_note")}
        onChange={(event) => setNote(event.target.value)}
      />
      <input
        aria-label={t("bookmarks_tags")}
        className={`w-full rounded-xl border border-line bg-surface p-2 text-body ${FOCUS}`}
        value={tags}
        placeholder={t("bookmarks_tags_placeholder")}
        onChange={(event) => setTags(event.target.value)}
      />
      <Button
        size="sm"
        disabled={busy || (!note.trim() && !tags.trim())}
        onClick={() => void save()}
      >
        {t("bookmarks_save_capture_save")}
      </Button>
      {saved && (
        <p role="status" className="text-caption text-muted">
          {t("components_flash_saved")}
        </p>
      )}
    </section>
  );
}
