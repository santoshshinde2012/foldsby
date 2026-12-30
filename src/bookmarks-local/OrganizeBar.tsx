import { useMemo, useState } from "react";
import { Icon } from "../components/icons";
import { Button } from "../components/ui/Button";
import { formatNumber, t } from "../i18n";
import type { LibraryData } from "./library-data";

export type LibraryTool = "edit" | "suggest" | "cleanup" | "topics";

export function OrganizeBar({
  data,
  open,
}: {
  data: LibraryData;
  open: (tool: LibraryTool) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const matched = useMemo(() => data.bookmarks.filter((b) => b.topicNames?.length).length, [data]);
  return (
    <section
      aria-labelledby="organize-library"
      className="mb-3 flex flex-wrap items-center justify-between gap-3 md:mb-4"
    >
      <Button
        className="w-full !justify-between md:!hidden"
        aria-controls="organize-tools"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
      >
        <Icon name="sparkles" className="shrink-0 text-link" />
        <span className="min-w-0 flex-1 truncate text-start">{t("organize_library")}</span>
        <Icon name="chevron-right" className={expanded ? "-rotate-90" : "rotate-90"} />
      </Button>
      <div className="hidden min-w-0 md:block">
        <h1 id="organize-library" className="text-display font-semibold tracking-tight">
          {t("organize_library")}
        </h1>
        <p className="mt-1 text-caption text-muted">
          {data.topics?.length
            ? t("topics_coverage", {
                matched: formatNumber(matched),
                total: formatNumber(data.bookmarks.length),
              })
            : t("organize_help")}
        </p>
      </div>
      <div
        id="organize-tools"
        className={`${expanded ? "flex" : "hidden"} max-w-full flex-wrap gap-2 md:flex [&_button]:!h-auto [&_button]:min-h-9 [&_button]:max-w-full [&_button]:!whitespace-normal [&_button]:py-1.5`}
      >
        <Button
          size="sm"
          variant="primary"
          aria-haspopup="dialog"
          leadingIcon={<Icon name="sparkles" />}
          onClick={() => open("suggest")}
        >
          {t("organize_names")}
        </Button>
        <Button
          size="sm"
          aria-haspopup="dialog"
          leadingIcon={<Icon name="folder" />}
          onClick={() => open("cleanup")}
        >
          {t("organize_groups")}
        </Button>
        <Button
          size="sm"
          aria-haspopup="dialog"
          leadingIcon={<Icon name="link" />}
          onClick={() => open("topics")}
        >
          {t("topics_title")}
        </Button>
      </div>
    </section>
  );
}
