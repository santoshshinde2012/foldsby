import { useState, type JSX } from "react";
import { FOCUS } from "../bookmarks/components";
import { Button } from "../components/ui/Button";
import { t } from "../i18n";

export function TagFilterBar({
  tags,
  tag,
  onTag,
}: {
  tags: readonly string[];
  tag: string | null;
  onTag: (tag: string | null) => void;
}): JSX.Element | null {
  const [open, setOpen] = useState(tags.length <= 8);
  if (!tags.length) return null;
  return (
    <section aria-label={t("bookmarks_tags")} className="mt-3">
      <button
        type="button"
        className={`mb-2 rounded-lg text-caption font-medium text-muted hover:text-ink ${FOCUS}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {t("bookmarks_tags")}
        {tag ? ` · ${tag}` : ""}
      </button>
      {open && (
        <div className="flex max-h-24 flex-wrap gap-2 overflow-y-auto">
          {tags.map((item) => (
            <Button
              key={item}
              size="sm"
              className="max-w-full !rounded-full"
              aria-pressed={tag === item}
              variant={tag === item ? "primary" : "secondary"}
              onClick={() => onTag(tag === item ? null : item)}
            >
              <bdi className="truncate">{item}</bdi>
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}
