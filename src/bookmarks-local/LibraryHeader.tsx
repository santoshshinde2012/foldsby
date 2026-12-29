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
    <header className="flex min-w-0 items-center gap-2.5 px-1">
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
      <BrandMark size={BRAND_TILE.lg.mark} />
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-title font-semibold leading-tight tracking-tight">
          {t("bookmarks_local_brand")}
        </h1>
        <p className="mt-0.5 truncate text-caption text-muted">
          {tp("bookmarks_header_status", count)}
        </p>
      </div>
      {children}
    </header>
  );
}
