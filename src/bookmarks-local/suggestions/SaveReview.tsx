import { useEffect, useState, type JSX } from "react";
import { Icon } from "../../components/icons";
import { Button, IconButton } from "../../components/ui/Button";
import { ALIGN_WITH_ROW, FOCUS } from "../../bookmarks/components";
import { t } from "../../i18n";
import type { ManagerData } from "../../lib/bookmarks/manager";
import { reason, reviewedFolders } from "./presentation";
import { decide, type Decision } from "./decide";
import { matchSave, recentSave, SAVE_KEY, type RecentSave, type Review } from "./session";

interface ReviewProps {
  data: ManagerData;
  onChange: (message?: string) => void;
  popup?: boolean;
}

function Card({ data, review, onChange, popup }: ReviewProps & { review: Review }): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [folderId, setFolderId] = useState(review.destination.id);
  const { bookmark, source, destination, proposal } = review;
  const folders = reviewedFolders(data, source);
  const selected = folders.find((folder) => folder.id === folderId);
  const act = async (choice: Decision) => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      await decide(review, choice);
      onChange(choice === "keep" ? t("components_flash_saved") : undefined);
    } catch {
      setError(true);
      onChange();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      aria-label={t("bookmarks_save_heading")}
      aria-busy={busy}
      className={
        popup
          ? "space-y-2 min-[370px]:space-y-3"
          : "mt-4 space-y-3 rounded-xl border border-line bg-surface p-4 sm:p-5"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-center gap-2 text-body font-semibold text-link">
          <Icon name="sparkles" className="shrink-0" />
          {t("bookmarks_save_heading")}
        </h2>
        <IconButton
          size="sm"
          className="shrink-0"
          disabled={busy}
          aria-label={t("bookmarks_save_skip")}
          title={t("bookmarks_save_skip")}
          onClick={() => void act("dismiss")}
        >
          <Icon name="x" />
        </IconButton>
      </div>
      <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-2 lg:gap-5">
        <div className="min-w-0">
          <p
            className={`line-clamp-2 break-words text-heading font-semibold leading-snug ${ALIGN_WITH_ROW}`}
            dir="auto"
            title={bookmark.title}
          >
            {bookmark.title || bookmark.host}
          </p>
          {bookmark.title && bookmark.title !== bookmark.host && (
            <p dir="ltr" className={`mt-0.5 truncate text-caption text-muted ${ALIGN_WITH_ROW}`}>
              {bookmark.host}
            </p>
          )}
          <p className="mt-1.5 break-words text-caption leading-normal text-muted">
            {t("bookmarks_save_status", { folder: source.path })}
          </p>
        </div>
        <div className="flex min-w-0 items-start gap-2.5 rounded-xl border border-accent/20 bg-accent-soft p-3">
          <Icon name="folder" className="mt-0.5 shrink-0 text-accent-text" />
          <div className="min-w-0 flex-1">
            <p
              className={`break-words text-body font-semibold leading-snug text-accent-text ${ALIGN_WITH_ROW}`}
              dir="auto"
            >
              {destination.path}
            </p>
            <p className="mt-1 break-words text-caption leading-normal text-muted">
              {reason(proposal)}
            </p>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {folders.length > 1 &&
          (choosing ? (
            <label className="block min-w-0 basis-full text-caption font-medium text-muted">
              {t("bookmarks_save_alternate")}
              <select
                autoFocus
                value={folderId}
                className={`mt-1.5 min-h-10 w-full rounded-lg border border-line bg-surface px-3 py-2 text-body font-normal text-ink ${FOCUS}`}
                disabled={busy}
                onChange={(e) => setFolderId(e.target.value)}
              >
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id} dir="auto">
                    {folder.path}
                  </option>
                ))}
              </select>
              {selected && selected.id !== destination.id && (
                <span
                  dir="auto"
                  className={`mt-2 block break-words font-medium text-ink ${ALIGN_WITH_ROW}`}
                >
                  {selected.path}
                </span>
              )}
            </label>
          ) : (
            <button
              type="button"
              className={`min-h-8 rounded-lg text-start text-caption font-medium text-link underline-offset-4 hover:underline disabled:opacity-50 ${FOCUS}`}
              disabled={busy}
              onClick={() => setChoosing(true)}
            >
              {t("bookmarks_save_alternate")}
            </button>
          ))}
        <div className="flex w-full flex-wrap gap-2 sm:ms-auto sm:w-auto">
          <Button
            variant="primary"
            className="!h-auto min-h-10 max-w-full grow !whitespace-normal py-2 sm:grow-0"
            disabled={busy || !selected}
            onClick={() => selected && void act(selected)}
            leadingIcon={<Icon name="folder-move" className="shrink-0" />}
          >
            {t(choosing ? "bookmarks_move" : "bookmarks_save_accept")}
          </Button>
          <Button
            className="!h-auto min-h-10 max-w-full grow !whitespace-normal py-2 sm:grow-0"
            disabled={busy}
            onClick={() => void act("keep")}
          >
            {t("bookmarks_save_keep")}
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-body text-danger-ink">
          {t("bookmarks_assistant_failed")}
        </p>
      )}
    </section>
  );
}

export function SaveReview(props: ReviewProps): JSX.Element | null {
  const [saved, setSaved] = useState<RecentSave | null>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let generation = 0;
    const read = () => {
      const current = ++generation;
      void recentSave().then(
        (value) => {
          if (current !== generation) return;
          setSaved(value);
          setFailed(false);
        },
        () => {
          if (current === generation) setFailed(true);
        },
      );
    };
    const onStorage = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes[SAVE_KEY]) read();
    };
    chrome.storage.session.onChanged.addListener(onStorage);
    read();
    return () => {
      generation++;
      chrome.storage.session.onChanged.removeListener(onStorage);
    };
  }, []);
  if (failed)
    return (
      <p role="alert" className="rounded-lg bg-danger-soft p-3 text-body text-danger-ink">
        {t("bookmarks_assistant_failed")}
      </p>
    );
  const review = saved && matchSave(props.data, saved);
  if (!review)
    return props.popup ? (
      <p
        role="status"
        className="flex items-center gap-2.5 rounded-xl bg-canvas p-3 text-body text-muted"
      >
        <Icon name="bookmark" className="shrink-0" />
        {t(saved === undefined ? "common_working" : "bookmarks_save_empty")}
      </p>
    ) : null;
  return <Card key={JSON.stringify(saved)} {...props} review={review} />;
}
