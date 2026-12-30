import { useState, type JSX } from "react";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/icons";
import { t } from "../i18n";
import { BOOKMARK_NOTE_MAX_CHARS, setBookmarkKnowledge } from "../lib/bookmarks/knowledge";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { setBookmarkTags } from "../lib/bookmarks/tags";
import type { LibraryData } from "./library-data";
import { TopicPicker } from "./TopicPicker";
import { draftTags, TAG_INPUT_LIMIT, tagsFit } from "./tag-draft";

export function SaveCapture({
  bookmark,
  topics,
  onChange,
}: {
  bookmark: ManagerBookmark;
  topics: LibraryData["topics"];
  onChange: () => void;
}): JSX.Element {
  const [note, setNote] = useState(bookmark.note ?? "");
  const [savedNote, setSavedNote] = useState(bookmark.note ?? null);
  const [tags, setTags] = useState(bookmark.tags?.join(", ") ?? "");
  const [savedTags, setSavedTags] = useState(tags);
  const [status, setStatus] = useState<"idle" | "busy" | "saved" | "failed">("idle");
  const busy = status === "busy";
  const valid = tagsFit(tags);
  const noteChanged = !!note.trim() && note.trim() !== savedNote;
  const tagsChanged = tags !== savedTags && draftTags(tags).length > 0;
  const canSave = !busy && valid && (noteChanged || tagsChanged);
  function updateTags(next: string) {
    setStatus("idle");
    setTags(next);
  }
  async function save() {
    if (!canSave) return;
    setStatus("busy");
    try {
      if (noteChanged) {
        await setBookmarkKnowledge(bookmark.id, bookmark.url, note.trim(), savedNote);
        setSavedNote(note.trim());
      }
      if (tagsChanged) {
        await setBookmarkTags(bookmark.id, bookmark.url, draftTags(tags));
        setSavedTags(tags);
      }
      setStatus("saved");
    } catch {
      setStatus("failed");
    } finally {
      onChange();
    }
  }
  return (
    <section
      aria-label={t("bookmarks_save_capture")}
      aria-busy={busy}
      className="space-y-2.5 border-t border-line pt-3.5"
    >
      <h2 className="text-body font-semibold">{t("bookmarks_save_capture")}</h2>
      <div className="divide-y divide-line rounded-lg border border-line-strong bg-surface">
        <label className="flex min-w-0 items-center gap-2 px-2.5 text-muted first:rounded-t-lg last:rounded-b-lg focus-within:text-link focus-within:outline focus-within:outline-2 focus-within:outline-accent">
          <Icon name="file-text" className="shrink-0" />
          <input
            aria-label={t("bookmarks_save_note")}
            className="h-9 min-w-0 flex-1 text-caption placeholder:text-faint focus-visible:!outline-none"
            value={note}
            disabled={busy}
            maxLength={BOOKMARK_NOTE_MAX_CHARS}
            placeholder={t("bookmarks_save_note")}
            onChange={(event) => {
              setStatus("idle");
              setNote(event.target.value);
            }}
          />
        </label>
        <label className="flex min-w-0 items-center gap-2 px-2.5 text-muted first:rounded-t-lg last:rounded-b-lg focus-within:text-link focus-within:outline focus-within:outline-2 focus-within:outline-accent">
          <span aria-hidden="true" className="w-4 shrink-0 text-center text-lead font-medium">
            #
          </span>
          <input
            aria-label={t("bookmarks_tags")}
            aria-invalid={!valid}
            className="h-9 min-w-0 flex-1 text-caption placeholder:text-faint focus-visible:!outline-none"
            maxLength={TAG_INPUT_LIMIT}
            disabled={busy}
            value={tags}
            placeholder={t("bookmarks_tags_placeholder")}
            onChange={(event) => updateTags(event.target.value)}
          />
        </label>
      </div>
      {!valid && (
        <p role="alert" className="text-caption text-danger-ink">
          {t("topics_tags_invalid")}
        </p>
      )}
      {status === "failed" && (
        <p role="alert" className="text-caption text-danger-ink">
          {t("errors_generic")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {!!topics?.length && (
          <div className="min-w-0 flex-[1_1_7rem]">
            <TopicPicker topics={topics} value={tags} onChange={updateTags} disabled={busy} />
          </div>
        )}
        <Button
          size="sm"
          className="!h-auto min-h-9 min-w-0 max-w-full grow !whitespace-normal py-1"
          disabled={!canSave}
          onClick={() => void save()}
        >
          {t("bookmarks_save_capture_save")}
        </Button>
        {status === "saved" && (
          <p
            role="status"
            className="inline-flex items-center gap-1 text-caption font-medium text-muted"
          >
            <Icon name="check" className="shrink-0 text-success" />
            {t("components_flash_saved")}
          </p>
        )}
      </div>
    </section>
  );
}
