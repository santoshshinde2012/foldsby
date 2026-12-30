import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import { FOCUS } from "../bookmarks/components";
import { Icon } from "../components/icons";
import { Button, IconButton } from "../components/ui/Button";
import { ConfirmActions, useTwoStepConfirm } from "../components/ui/confirm";
import { t } from "../i18n";
import {
  BOOKMARK_NOTE_MAX_CHARS,
  BookmarkKnowledgeError,
  bookmarkDisplayTitle,
  setBookmarkKnowledge,
} from "../lib/bookmarks/knowledge";
import type { LibraryData } from "./library-data";
import { LinkContext } from "./LinkContext";
import { draftTags, TAG_INPUT_LIMIT, tagsFit } from "./tag-draft";
import type { ManagerFolder } from "../lib/bookmarks/manager";
import { unopenableReason, type ManagerBookmark } from "../lib/bookmarks/search";
import { emptiedByMove } from "./bulk-triage";
import { MoveImpactWarning } from "./MoveImpactWarning";
import { canFileIn, fileBookmark, fileReviewSuggestion } from "./moves";
import { editBookmark } from "./mutations";
import { relatedBookmarks } from "./related";
import { setBookmarkTags } from "../lib/bookmarks/tags";

export type ReviewTarget = { bookmark: ManagerBookmark } & (
  | { kind: "related" }
  | { kind: "note" }
  | { kind: "tags" }
  | {
      kind: "manage";
      copies: readonly ManagerBookmark[];
      noteAvailable: boolean;
      moveAvailable: boolean;
    }
  | { kind: "move"; folders: readonly ManagerFolder[]; proposed?: ManagerFolder }
);

const field =
  "w-full rounded-xl border border-line-strong bg-canvas p-3 text-body text-ink " + FOCUS;

export function MatchedText({ value, pattern }: { value: string; pattern: RegExp | null }) {
  return pattern
    ? value.split(pattern).map((part, i) =>
        i % 2 ? (
          <mark key={i} className="bg-accent-soft text-accent-text">
            {part}
          </mark>
        ) : (
          part
        ),
      )
    : value;
}

export function BookmarkLink({
  bookmark,
  pattern = null,
}: {
  bookmark: ManagerBookmark;
  pattern?: RegExp | null;
}): JSX.Element {
  const reason = unopenableReason(bookmark.url);
  if (reason)
    return (
      <span className="block truncate" title={reason}>
        {bookmarkDisplayTitle(bookmark)}
      </span>
    );
  return (
    <a
      className={`line-clamp-2 break-words rounded font-semibold hover:text-link md:line-clamp-1 ${FOCUS}`}
      dir="auto"
      title={bookmark.url}
      aria-label={bookmarkDisplayTitle(bookmark)}
      href={bookmark.url}
      target="_blank"
      rel="noopener noreferrer"
    >
      <MatchedText value={bookmarkDisplayTitle(bookmark)} pattern={pattern} />
    </a>
  );
}

// The dialog owns the snapshot from the click, including native destination
// IDs. Keep it across refreshes so an intervening edit never changes approval.
export function BookmarkDialog({
  target,
  onReview,
  data,
  canMove,
  onClose,
  onChange,
}: {
  target: ReviewTarget;
  onReview: (target: ReviewTarget) => void;
  data: LibraryData;
  canMove: boolean;
  onClose: () => void;
  onChange: (message?: string) => void;
}): JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null);
  const { bookmark } = target;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [text, setText] = useState(
    target.kind === "note"
      ? (bookmark.note ?? "")
      : target.kind === "tags"
        ? (bookmark.tags ?? []).join(", ")
        : bookmark.title,
  );
  const [folderId, setFolderId] = useState(
    target.kind === "move" ? (target.proposed?.id ?? "") : "",
  );
  const related = useMemo(
    () => (target.kind === "related" ? relatedBookmarks(bookmark, data.bookmarks) : []),
    [target, bookmark, data.bookmarks],
  );
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  async function apply(write: () => Promise<unknown>, failure: string, success?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await write();
      onChange(success);
      onClose();
    } catch (cause) {
      setError(
        cause instanceof BookmarkKnowledgeError && cause.code === "limit"
          ? t("bookmarks_local_note_limit")
          : failure,
      );
      // A move can reach Chrome before the learning write fails.
      onChange();
    } finally {
      setBusy(false);
    }
  }
  const saveNote = (value: string | null) =>
    apply(
      () => setBookmarkKnowledge(bookmark.id, bookmark.url, value, bookmark.note ?? null),
      t("bookmarks_local_failed"),
      t("components_flash_saved"),
    );
  const remove = useTwoStepConfirm({
    onConfirm: () => {
      if (target.kind === "note") void saveNote(null);
      if (target.kind === "manage")
        void apply(
          () => editBookmark(bookmark, { remove: true, copies: target.copies }),
          t("bookmarks_toast_delete_failed"),
          t("bookmarks_toast_deleted"),
        );
    },
  });
  const destination =
    target.kind === "move" ? target.folders.find((f) => f.id === folderId) : undefined;
  const emptied = useMemo(
    () =>
      target.kind === "move" && destination && destination.id !== target.proposed?.id
        ? emptiedByMove([bookmark], destination.id, data.folders)
        : [],
    [bookmark, target, destination, data.folders],
  );
  const source = data.folders.find((f) => f.id === bookmark.parentId);
  const heading =
    target.kind === "move"
      ? t("bookmarks_move")
      : target.kind === "related"
        ? t("bookmarks_local_related")
        : target.kind === "note"
          ? t("options_bookmarks_restore_note_label")
          : target.kind === "tags"
            ? t("topics_link")
            : t("bookmarks_rename_input_label");
  return (
    <dialog
      ref={dialog}
      aria-label={heading}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-5 text-ink shadow-float backdrop:bg-scrim/60"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-title font-semibold">{heading}</h2>
        <IconButton
          type="button"
          size="sm"
          disabled={busy}
          onClick={onClose}
          aria-label={t("options_bookmarks_close_button")}
        >
          <Icon name="x" />
        </IconButton>
      </div>
      <div className="mb-5 mt-3 space-y-1 rounded-xl bg-raised p-3 text-caption text-muted">
        <p dir="auto" className="break-words text-lead font-medium text-ink">
          {bookmarkDisplayTitle(bookmark)}
        </p>
        <p className="break-all" dir="ltr">
          {bookmark.url}
        </p>
        <p className="break-words" dir="auto">
          {bookmark.folderPath}
        </p>
      </div>
      {target.kind === "manage" && (
        <div className="mb-4 flex flex-wrap gap-2 md:hidden">
          {target.noteAvailable && (
            <Button
              size="sm"
              disabled={busy || text !== bookmark.title || remove.armed}
              onClick={() => onReview({ kind: "note", bookmark })}
            >
              {t("options_bookmarks_restore_note_label")}
            </Button>
          )}
          {source && target.moveAvailable && (
            <Button
              size="sm"
              disabled={!canMove || busy || text !== bookmark.title || remove.armed}
              onClick={() =>
                onReview({
                  kind: "move",
                  bookmark,
                  folders: data.folders.filter((f) => canFileIn(source, f)),
                })
              }
            >
              {t("bookmarks_move")}
            </Button>
          )}
          {!unopenableReason(bookmark.url) && (
            <Button
              size="sm"
              disabled={busy || text !== bookmark.title || remove.armed}
              onClick={() => onReview({ kind: "related", bookmark })}
            >
              {t("bookmarks_local_related")}
            </Button>
          )}
        </div>
      )}
      {target.kind === "related" &&
        (related.length === 0 ? (
          <p className="text-body text-muted">{t("bookmarks_local_no_related")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {related.map((item) => (
              <li key={item.id} className="py-2 text-lead">
                <BookmarkLink bookmark={item} />
                <p className="truncate text-caption text-muted">
                  <bdi>{item.host}</bdi> · <bdi>{item.folderPath}</bdi>
                </p>
              </li>
            ))}
          </ul>
        ))}
      {target.kind === "move" && (
        <>
          <select
            aria-label={t("bookmarks_move_dialog_label")}
            value={folderId}
            disabled={busy}
            className={field}
            onChange={(event) => {
              setError("");
              setFolderId(event.target.value);
            }}
          >
            <option value="" disabled>
              {t("bookmarks_move")}
            </option>
            {target.folders.map((folder) => (
              <option key={folder.id} value={folder.id} dir="auto">
                {folder.path}
              </option>
            ))}
          </select>
          {destination && (
            <p className="mt-2 break-words text-body font-medium" dir="auto">
              {destination.path}
            </p>
          )}
          {emptied.length > 0 && (
            <div className="mt-2">
              <MoveImpactWarning folders={emptied} />
            </div>
          )}
          <p className="mt-2 text-caption text-muted">{t("bookmarks_local_learn")}</p>
          <div className="mt-5 flex justify-end">
            <Button
              type="button"
              variant="primary"
              disabled={!destination || !canMove || busy}
              onClick={() =>
                destination &&
                void apply(
                  () =>
                    destination.id === target.proposed?.id
                      ? fileReviewSuggestion(bookmark, destination)
                      : fileBookmark(bookmark, destination),
                  t("bookmarks_toast_move_failed"),
                )
              }
            >
              {t("bookmarks_move")}
            </Button>
          </div>
        </>
      )}
      {(target.kind === "manage" || target.kind === "note" || target.kind === "tags") && (
        <>
          {target.kind === "note" || target.kind === "tags" ? (
            <textarea
              aria-label={
                target.kind === "tags" ? t("bookmarks_tags") : t("bookmarks_source_note_label")
              }
              dir="auto"
              rows={target.kind === "tags" ? 2 : 4}
              maxLength={target.kind === "tags" ? TAG_INPUT_LIMIT : BOOKMARK_NOTE_MAX_CHARS}
              className={field}
              placeholder={
                target.kind === "tags"
                  ? t("bookmarks_tags_placeholder")
                  : t("bookmarks_source_note_placeholder")
              }
              value={text}
              disabled={busy}
              onChange={(event) => setText(event.target.value)}
            />
          ) : (
            <input
              aria-label={heading}
              dir="auto"
              className={field}
              value={text}
              disabled={busy}
              onChange={(event) => setText(event.target.value)}
            />
          )}
          {target.kind === "tags" && (
            <LinkContext
              bookmark={bookmark}
              topics={data.topics}
              tags={text}
              update={setText}
              busy={busy}
            />
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            {(target.kind === "manage" || (target.kind === "note" && bookmark.note)) && (
              <ConfirmActions
                armed={remove.armed}
                busy={busy}
                onArm={remove.arm}
                onCancel={remove.cancel}
                onConfirm={remove.confirm}
                armLabel={
                  target.kind === "manage"
                    ? t("bookmarks_delete")
                    : t("bookmarks_source_review_remove")
                }
                confirmLabel={t("bookmarks_delete_confirm")}
              />
            )}
            {!remove.armed && (
              <Button
                type="button"
                className="ms-auto"
                variant="primary"
                disabled={
                  busy ||
                  (target.kind === "tags" && !tagsFit(text)) ||
                  (target.kind !== "tags" && !text.trim()) ||
                  text.trim() ===
                    (target.kind === "note"
                      ? bookmark.note
                      : target.kind === "tags"
                        ? (bookmark.tags ?? []).join(", ")
                        : bookmark.title)
                }
                onClick={() =>
                  target.kind === "note"
                    ? void saveNote(text.trim())
                    : target.kind === "tags"
                      ? void apply(
                          () => setBookmarkTags(bookmark.id, bookmark.url, draftTags(text)),
                          t("bookmarks_local_failed"),
                          t("components_flash_saved"),
                        )
                      : void apply(
                          () => editBookmark(bookmark, { title: text }),
                          t("bookmarks_toast_rename_failed"),
                          t("bookmarks_toast_renamed"),
                        )
                }
              >
                {target.kind === "manage" ? t("bookmarks_rename") : t("bookmarks_local_save")}
              </Button>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-danger-soft p-3 text-body text-danger-ink">
          {error}
        </p>
      )}
    </dialog>
  );
}
