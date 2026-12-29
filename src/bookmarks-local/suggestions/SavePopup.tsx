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
    <main className="w-96 max-w-full space-y-2 bg-surface px-3 py-2 text-ink min-[370px]:space-y-3 min-[370px]:p-4">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2 min-[370px]:pb-3">
        <h1
          className="flex items-center gap-2 text-heading font-semibold tracking-tight"
          title={t("bookmarks_local_title")}
        >
          <BrandMark size={BRAND_TILE.lg.mark} />
          {t("bookmarks_local_brand")}
        </h1>
        <Button
          size="sm"
          variant="ghost"
          className="!h-auto min-h-8 max-w-full !whitespace-normal py-1"
          trailingIcon={<Icon name="chevron-right" className="shrink-0" />}
          onClick={() => void showLibrary().catch(() => flash(t("errors_generic"), "error"))}
        >
          {t("bookmarks_save_library")}
        </Button>
      </header>
      {recovery}
      {canMove && <SaveReview data={data} popup onChange={onChange} />}
      <SaveCapture data={data} onChange={refresh} />
      <footer className="flex items-start gap-2 text-caption leading-normal text-muted">
        <Icon name="shield" className="mt-0.5 shrink-0" />
        <p>{t("bookmarks_save_local")}</p>
      </footer>
      {feedback}
    </main>
  );
}
