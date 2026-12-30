import type { JSX } from "react";
import { Icon } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { BrandMark } from "../../components/ui/BrandMark";
import { t } from "../../i18n";
import { isWebUrl } from "../../lib/bookmarks/knowledge";
import type { LibraryData } from "../library-data";
import { BRAND_TILE } from "../../tokens/scale";
import { useMoveReview } from "../useMoveReview";
import { SavedPage, SaveSuggestion, useRecentSave } from "./SaveReview";
import { matchSave } from "./session";
import { showLibrary } from "./toolbar";
import { SaveCapture } from "../SaveCapture";

export function SavePopup({
  data,
  refresh,
}: {
  data: LibraryData;
  refresh: () => void;
}): JSX.Element {
  const { recovery, canMove, onChange, flash, feedback } = useMoveReview(data, refresh);
  const { saved, failed } = useRecentSave();
  const review = canMove && saved && matchSave(data, saved);
  const bookmark =
    saved &&
    data.bookmarks.find(
      (item) =>
        item.id === saved.id && item.url === saved.url && item.dateAdded === saved.dateAdded,
    );
  return (
    <main className="w-96 max-w-full bg-surface text-ink">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5 min-[370px]:px-5">
        <h1
          className="flex items-center gap-2 text-heading font-semibold tracking-tight"
          title={t("bookmarks_local_title")}
        >
          <BrandMark size={BRAND_TILE.md.mark} />
          {t("bookmarks_local_brand")}
        </h1>
        <Button
          size="sm"
          variant="ghost"
          className="-me-2 !h-auto min-h-8 max-w-full !whitespace-normal !px-2 py-1"
          trailingIcon={<Icon name="chevron-right" className="shrink-0" />}
          onClick={() => void showLibrary().catch(() => flash(t("errors_generic"), "error"))}
        >
          {t("bookmarks_save_library")}
        </Button>
      </header>
      <div className="space-y-4 p-4 min-[370px]:px-5">
        {recovery}
        {failed ? (
          <p role="alert" className="rounded-lg bg-danger-soft p-3 text-body text-danger-ink">
            {t("bookmarks_assistant_failed")}
          </p>
        ) : review ? (
          <SaveSuggestion
            key={JSON.stringify(saved)}
            data={data}
            review={review}
            popup
            onChange={onChange}
          />
        ) : canMove || bookmark ? (
          <div className="space-y-2">
            {bookmark && <SavedPage bookmark={bookmark} />}
            {canMove && (
              <p role="status" className="flex items-center gap-2 text-caption text-muted">
                <Icon name="bookmark" className="shrink-0" />
                {t(saved === undefined ? "common_working" : "bookmarks_save_empty")}
              </p>
            )}
          </div>
        ) : null}
        {!failed && bookmark && isWebUrl(bookmark.url) && (
          <SaveCapture
            key={JSON.stringify([bookmark.id, bookmark.url, bookmark.dateAdded])}
            bookmark={bookmark}
            topics={data.topics}
            onChange={refresh}
          />
        )}
      </div>
      <footer className="flex items-start gap-2 border-t border-line bg-canvas px-4 py-3 text-label leading-normal text-muted min-[370px]:px-5">
        <Icon name="shield" className="mt-0.5 shrink-0 text-success" />
        <p>{t("bookmarks_save_local")}</p>
      </footer>
      {feedback}
    </main>
  );
}
