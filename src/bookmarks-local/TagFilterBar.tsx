import { useState, type JSX } from "react";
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
  const [open, setOpen] = useState(true);
  if (!tags.length) return null;
  return (
    <section aria-label={t("bookmarks_tags")} className="mt-3">
      <button
        type="button"
        className="mb-2 text-caption font-medium text-muted"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {t("bookmarks_tags")}
      </button>
      {open && (
        <div className="flex flex-wrap gap-2">
          {tags.map((item) => (
            <Button
              key={item}
              size="sm"
              variant={tag === item ? "primary" : "secondary"}
              onClick={() => onTag(tag === item ? null : item)}
            >
              {item}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}
