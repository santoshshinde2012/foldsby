import { useEffect, useRef, useState, type JSX } from "react";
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
}

export function SavedPage({ bookmark }: Pick<Review, "bookmark">) {
  return (
    <div className="min-w-0">
      <p
        className={`line-clamp-2 break-words text-heading font-semibold leading-snug tracking-tight ${ALIGN_WITH_ROW}`}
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
    </div>
  );
}

export function SaveSuggestion({
  data,
  review,
  onChange,
  popup = false,
}: ReviewProps & { review: Review; popup?: boolean }): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [folderId, setFolderId] = useState(review.destination.id);
  const toggle = useRef<HTMLButtonElement>(null);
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
  const closeChooser = () => {
    setChoosing(false);
    setFolderId(destination.id);
    toggle.current?.focus();
  };
  return (
    <section
      aria-label={t("bookmarks_save_heading")}
      aria-busy={busy}
      className={
        popup
          ? "space-y-3"
          : "mt-4 space-y-3 rounded-xl border border-accent/20 bg-surface p-3 sm:p-4"
      }
    >
      <div
        className={
          popup ? "space-y-3" : "relative grid items-center gap-3 lg:grid-cols-2 lg:gap-5 lg:pe-10"
        }
      >
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <SavedPage bookmark={bookmark} />
            <IconButton
              size="sm"
              className={
                popup
                  ? "-me-1 -mt-1 shrink-0"
                  : "-me-1 -mt-1 shrink-0 lg:absolute lg:end-0 lg:top-0"
              }
              disabled={busy}
              aria-label={t("bookmarks_save_skip")}
              title={t("bookmarks_save_skip")}
              onClick={() => void act("dismiss")}
            >
              <Icon name="x" />
            </IconButton>
          </div>
          <div className="mt-2 flex items-start gap-1.5 text-caption leading-normal text-muted">
            <Icon name="check" className="mt-0.5 shrink-0 text-success" />
            <p className="min-w-0 break-words">
              {t("bookmarks_save_status", { folder: source.path })}
            </p>
          </div>
        </div>
        <div className="min-w-0 rounded-xl bg-accent-soft px-3.5 py-3">
          {choosing ? (
            <div>
              <label className="block text-caption font-medium text-accent-text">
                {t("bookmarks_save_alternate")}
                <select
                  autoFocus
                  value={folderId}
                  className={`mt-2 min-h-10 w-full min-w-0 truncate rounded-lg border border-line-strong bg-surface px-2 text-body font-normal text-ink ${FOCUS}`}
                  disabled={busy}
                  onChange={(e) => setFolderId(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Escape") return;
                    e.preventDefault();
                    e.stopPropagation();
                    closeChooser();
                  }}
                >
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id} dir="auto">
                      {folder.path}
                    </option>
                  ))}
                </select>
              </label>
              {selected && (
                <p
                  dir="auto"
                  className={`mt-1.5 break-words text-caption text-muted ${ALIGN_WITH_ROW}`}
                >
                  {selected.path}
                </p>
              )}
            </div>
          ) : (
            <>
              <h2 className="flex items-center gap-1.5 text-label font-medium text-accent-text">
                <Icon name="sparkles" className="shrink-0" />
                {t("bookmarks_save_heading")}
              </h2>
              <p
                className={`mt-1 break-words text-lead font-semibold tracking-tight ${ALIGN_WITH_ROW}`}
                dir="auto"
              >
                {destination.path}
              </p>
              <p className="mt-0.5 break-words text-caption leading-normal text-muted">
                {reason(proposal)}
              </p>
            </>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        {(choosing || folders.length > 1) && (
          <button
            ref={toggle}
            type="button"
            className={`inline-flex min-h-8 max-w-full items-center gap-1 rounded-lg text-start text-caption font-medium text-link underline-offset-4 hover:underline disabled:opacity-50 ${FOCUS}`}
            disabled={busy}
            aria-expanded={choosing}
            onClick={() => (choosing ? closeChooser() : setChoosing(true))}
          >
            {t(choosing ? "native_back" : "bookmarks_save_alternate")}
            <Icon
              name="chevron-right"
              className={choosing ? "shrink-0 -rotate-90" : "shrink-0 rotate-90"}
            />
          </button>
        )}
        <div className="flex w-full flex-wrap gap-2 sm:ms-auto sm:w-auto">
          <Button
            variant="primary"
            className="!h-auto min-h-10 min-w-0 max-w-full grow !whitespace-normal py-2 sm:grow-0"
            disabled={busy || !selected}
            onClick={() => selected && void act(selected)}
            leadingIcon={<Icon name="folder-move" className="shrink-0" />}
          >
            {t(choosing ? "bookmarks_move" : "bookmarks_save_accept")}
          </Button>
          <Button
            className="!h-auto min-h-10 min-w-0 max-w-full grow !whitespace-normal py-2 sm:grow-0"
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

// Both the proposed move and the note editor must describe the same save.
// Ignore late reads when Chrome replaces the saved item or the view unmounts.
export function useRecentSave() {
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
  return { saved, failed };
}

export function SaveReview(props: ReviewProps): JSX.Element | null {
  const { saved, failed } = useRecentSave();
  if (failed)
    return (
      <p role="alert" className="rounded-lg bg-danger-soft p-3 text-body text-danger-ink">
        {t("bookmarks_assistant_failed")}
      </p>
    );
  const review = saved && matchSave(props.data, saved);
  return review ? <SaveSuggestion key={JSON.stringify(saved)} {...props} review={review} /> : null;
}
