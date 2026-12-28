import type { JSX, ReactNode } from "react";
import { BrandMark } from "../components/ui/BrandMark";
import { Icon } from "../components/icons";
import { IconButton } from "../components/ui/Button";
import { t, tp } from "../i18n";
import { BRAND_TILE } from "../tokens/scale";

export function LibraryHeader({
  count,
  compact,
  drawerOpen,
  onToggleDrawer,
  children,
}: {
  count: number;
  compact: boolean;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  children?: ReactNode;
}): JSX.Element {
  return (
    <header className="flex items-center gap-3 px-2">
      {compact && (
        <IconButton
          size="sm"
          aria-label={t("bookmarks_compact_menu")}
          aria-expanded={drawerOpen}
          onClick={onToggleDrawer}
        >
          <Icon name="list" />
        </IconButton>
      )}
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-tile"
      >
        <BrandMark size={BRAND_TILE.md.mark} />
      </span>
      <div className="min-w-0">
        <h1 className="text-heading font-semibold tracking-tight">{t("bookmarks_local_brand")}</h1>
        <p className="text-caption text-muted">{tp("bookmarks_header_status", count)}</p>
      </div>
      {children}
    </header>
  );
}
