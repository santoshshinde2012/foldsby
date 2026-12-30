import { useState, type ReactNode } from "react";
import { Icon } from "../components/icons";
import { Button, IconButton } from "../components/ui/Button";
import { formatNumber, t } from "../i18n";
import { TagFilterBar } from "./TagFilterBar";

export function SearchToolbar({
  children,
  tags,
  tag,
  older,
  untagged,
  onTag,
  onOlder,
  onUntagged,
  showTip,
}: {
  children: ReactNode;
  tags: string[];
  tag: string | null;
  older: boolean;
  untagged: boolean;
  showTip: boolean;
  onTag: (tag: string | null) => void;
  onOlder: (value: boolean) => void;
  onUntagged: (value: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [tips, setTips] = useState(false);
  const count = Number(older) + Number(untagged) + Number(!!tag);
  return (
    <div className="mb-3 md:mb-6">
      <div className="flex min-w-0 items-center gap-1.5 md:gap-3">
        {children}
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="search-filters"
          aria-label={t("library_filters")}
          title={t("library_filters")}
          onClick={() => setExpanded((v) => !v)}
          className={`flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border px-3 text-body font-medium transition-colors md:min-h-12 md:px-4 ${expanded || count ? "border-accent/30 bg-accent-soft text-accent-text" : "border-line bg-surface text-muted hover:bg-raised hover:text-ink"}`}
        >
          <Icon name="filter" size={18} />
          <span className="hidden md:inline">{t("library_filters")}</span>
          {count > 0 && (
            <span className="flex size-5 items-center justify-center rounded-full bg-brand-cta text-label text-cta-ink">
              {formatNumber(count)}
            </span>
          )}
        </button>
        <IconButton
          aria-label={t("library_search_tips")}
          title={t("library_search_tips")}
          aria-expanded={tips}
          aria-controls="search-tips"
          className="hidden shrink-0 md:inline-flex"
          onClick={() => setTips((v) => !v)}
        >
          <Icon name="keyboard" size={21} />
        </IconButton>
      </div>
      <div
        id="search-tips"
        hidden={!tips && !showTip}
        className="mt-3 space-y-1 rounded-xl bg-raised px-4 py-3 text-caption text-muted"
      >
        {tips && (
          <>
            <p className="font-medium text-ink">{t("bookmarks_search_hint")}</p>
            <p>{t("library_search_help")}</p>
          </>
        )}
        <p>{t("native_search_tip")}</p>
      </div>
      <div
        hidden={!expanded}
        id="search-filters"
        className="mt-3 rounded-xl border border-line bg-canvas p-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            aria-pressed={untagged}
            className="!h-auto min-h-8 max-w-full !whitespace-normal py-1"
            variant={untagged ? "primary" : "secondary"}
            onClick={() => {
              if (!untagged) onTag(null);
              onUntagged(!untagged);
            }}
          >
            {t("bookmarks_filter_untagged")}
          </Button>
          <Button
            size="sm"
            aria-pressed={older}
            className="!h-auto min-h-8 max-w-full !whitespace-normal py-1"
            variant={older ? "primary" : "secondary"}
            onClick={() => onOlder(!older)}
          >
            {t("bookmarks_filter_older")}
          </Button>
          {count > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="ms-auto !text-link"
              onClick={() => {
                onTag(null);
                onOlder(false);
                onUntagged(false);
              }}
            >
              {t("library_clear_filters")}
            </Button>
          )}
        </div>
        <TagFilterBar
          tags={tags}
          tag={tag}
          onTag={(next) => {
            if (next) onUntagged(false);
            onTag(next);
          }}
        />
      </div>
    </div>
  );
}
