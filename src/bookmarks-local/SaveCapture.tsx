import { useEffect, useState, type JSX } from "react";
import { Button } from "../components/ui/Button";
import { FOCUS } from "../bookmarks/components";
import { t } from "../i18n";
import { isWebUrl, setBookmarkKnowledge } from "../lib/bookmarks/knowledge";
import { setBookmarkTags } from "../lib/bookmarks/tags";
import type { LibraryData } from "./library-data";
import { TopicPicker } from "./TopicPicker";
import { draftTags, TAG_INPUT_LIMIT, tagsFit } from "./tag-draft";
import { recentSave, SAVE_KEY } from "./suggestions/session";

export function SaveCapture({
  data,
  onChange,
}: {
  data: LibraryData;
  onChange: () => void;
}): JSX.Element | null {
  const [bookmarkId, setBookmarkId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const read = () => {
      void recentSave().then((value) => setBookmarkId(value?.id ?? null));
    };
    const onStorage = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes[SAVE_KEY]) read();
    };
    chrome.storage.session.onChanged.addListener(onStorage);
    read();
    return () => chrome.storage.session.onChanged.removeListener(onStorage);
  }, []);
  const bookmark = data.bookmarks.find((item) => item.id === bookmarkId);
  if (!bookmark || !isWebUrl(bookmark.url)) return null;
  async function save() {
    if (!bookmark || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (note.trim()) await setBookmarkKnowledge(bookmark.id, bookmark.url, note.trim());
      if (tags.trim()) await setBookmarkTags(bookmark.id, bookmark.url, draftTags(tags));
      setSaved(true);
      onChange();
    } catch {
      setFailed(true);
      onChange();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label={t("bookmarks_save_capture")}
      className="space-y-2 rounded-xl border border-line bg-raised p-3"
    >
      <p className="text-body font-medium text-ink">{t("bookmarks_save_capture")}</p>
      <input
        aria-label={t("bookmarks_save_note")}
        className={`h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-caption placeholder:text-faint ${FOCUS}`}
        value={note}
        maxLength={1200}
        placeholder={t("bookmarks_save_note")}
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <input
          aria-label={t("bookmarks_tags")}
          className={`h-9 min-w-0 flex-[1_1_10rem] rounded-lg border border-line bg-surface px-2.5 text-caption placeholder:text-faint ${FOCUS}`}
          maxLength={TAG_INPUT_LIMIT}
          value={tags}
          placeholder={t("bookmarks_tags_placeholder")}
          onChange={(event) => setTags(event.target.value)}
        />
        <Button
          size="sm"
          className="!h-auto min-h-9 max-w-full grow !whitespace-normal py-1"
          disabled={busy || !tagsFit(tags) || (!note.trim() && !tags.trim())}
          onClick={() => void save()}
        >
          {t("bookmarks_save_capture_save")}
        </Button>
      </div>
      <TopicPicker topics={data.topics} value={tags} onChange={setTags} disabled={busy} />
      {!tagsFit(tags) && (
        <p role="alert" className="text-caption text-danger-ink">
          {t("topics_tags_invalid")}
        </p>
      )}
      {failed && (
        <p role="alert" className="text-caption text-danger-ink">
          {t("errors_generic")}
        </p>
      )}
      {saved && (
        <p role="status" className="text-caption text-muted">
          {t("components_flash_saved")}
        </p>
      )}
    </section>
  );
}
