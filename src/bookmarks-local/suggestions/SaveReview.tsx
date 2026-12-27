import { useEffect, useState, type JSX } from "react";
import { Icon } from "../../components/icons";
import { Button, IconButton } from "../../components/ui/Button";
import { FOCUS } from "../../bookmarks/components";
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
      className={
        popup ? "space-y-3" : "mt-4 space-y-3 rounded-2xl border border-line bg-raised p-4"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-body font-semibold text-link">
          <Icon name="sparkles" />
          {t("bookmarks_save_heading")}
        </h2>
        <IconButton
          size="sm"
          disabled={busy}
          aria-label={t("bookmarks_save_skip")}
          title={t("bookmarks_save_skip")}
          onClick={() => void act("dismiss")}
        >
          <Icon name="x" />
        </IconButton>
      </div>
      <div className="grid items-center gap-3 lg:grid-cols-2">
        <div className="min-w-0">
          <p
            className="line-clamp-2 break-words text-lead font-semibold"
            dir="auto"
            title={bookmark.title}
          >
            {bookmark.title || bookmark.host}
          </p>
          <p dir="ltr" className="mt-0.5 truncate text-start text-caption text-muted">
            {bookmark.host}
          </p>
          <p className="mt-2 break-words text-caption text-muted">
            {t("bookmarks_save_status", { folder: source.path })}
          </p>
        </div>
        <div className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3 text-ink">
          <Icon name="folder" className="mt-0.5 shrink-0 text-link" />
          <div className="min-w-0 flex-1">
            <p className="break-words text-body font-semibold" dir="auto">
              {destination.path}
            </p>
            <p className="mt-1 break-words text-caption text-muted">{reason(proposal)}</p>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {folders.length > 1 &&
          (choosing ? (
            <label className="block min-w-0 basis-full text-caption text-muted">
              {t("bookmarks_save_alternate")}
              <select
                autoFocus
                value={folderId}
                className={`mt-1 w-full rounded-xl border border-line bg-surface p-2 text-body text-ink ${FOCUS}`}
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
                <span dir="auto" className="mt-2 block break-words font-semibold text-ink">
                  {selected.path}
                </span>
              )}
            </label>
          ) : (
            <button
              type="button"
              className={`rounded text-body font-medium text-link hover:underline ${FOCUS}`}
              disabled={busy}
              onClick={() => setChoosing(true)}
            >
              {t("bookmarks_save_alternate")}
            </button>
          ))}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            disabled={busy || !selected}
            onClick={() => selected && void act(selected)}
            leadingIcon={<Icon name="folder-move" />}
          >
            {t(choosing ? "bookmarks_move" : "bookmarks_save_accept")}
          </Button>
          <Button disabled={busy} onClick={() => void act("keep")}>
            {t("bookmarks_save_keep")}
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-body text-danger-ink">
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
      <p role="alert" className="text-body text-danger-ink">
        {t("bookmarks_assistant_failed")}
      </p>
    );
  const review = saved && matchSave(props.data, saved);
  if (!review)
    return props.popup ? (
      <p role="status" className="text-body text-muted">
        {t(saved === undefined ? "common_working" : "bookmarks_save_empty")}
      </p>
    ) : null;
  return <Card key={JSON.stringify(saved)} {...props} review={review} />;
}
