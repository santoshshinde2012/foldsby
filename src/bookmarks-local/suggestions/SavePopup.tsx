import type { JSX } from "react";
import { Icon } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { BrandMark } from "../../components/ui/BrandMark";
import { t } from "../../i18n";
import type { ManagerData } from "../../lib/bookmarks/manager";
import { BRAND_TILE } from "../../tokens/scale";
import { useMoveReview } from "../useMoveReview";
import { SaveReview } from "./SaveReview";
import { showLibrary } from "./toolbar";
import { SaveCapture } from "../SaveCapture";

export function SavePopup({
  data,
  refresh,
}: {
  data: ManagerData;
  refresh: () => void;
}): JSX.Element {
  const { recovery, canMove, onChange, flash, feedback } = useMoveReview(data, refresh);
  return (
    <main className="w-96 max-w-full space-y-4 bg-canvas p-5 text-ink">
      <header className="flex items-center gap-2 border-b border-line pb-3 text-body font-semibold">
        <BrandMark size={BRAND_TILE.md.mark} />
        {t("bookmarks_local_title")}
      </header>
      {recovery}
      {canMove && <SaveReview data={data} popup onChange={onChange} />}
      <SaveCapture data={data} onChange={refresh} />
      <footer className="space-y-3 border-t border-line pt-3">
        <p className="flex items-start gap-2 text-caption text-muted">
          <Icon name="shield" className="shrink-0" />
          {t("bookmarks_save_local")}
        </p>
        <Button
          size="sm"
          className="w-full"
          onClick={() => void showLibrary().catch(() => flash(t("errors_generic"), "error"))}
        >
          {t("bookmarks_save_library")}
        </Button>
      </footer>
      {feedback}
    </main>
  );
}
