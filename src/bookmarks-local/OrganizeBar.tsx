import { useMemo, useState, type ReactNode } from "react";
import { Icon } from "../components/icons";
import { formatNumber, t } from "../i18n";
import type { LibraryData } from "./library-data";

export type LibraryTool = "edit" | "suggest" | "cleanup" | "topics";

const tools = [
  ["suggest", "organize_names", "library_name_help", "text-chart-violet"],
  ["cleanup", "organize_groups", "library_group_help", "text-chart-coral"],
  ["topics", "topics_title", "library_topic_help", "text-chart-teal"],
] as const;

// A repeated folded-paper motif distinguishes the three workflows at a glance.
function ToolMark({ tool }: { tool: Exclude<LibraryTool, "edit"> }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 56 56"
      fill="currentColor"
      className="size-10 shrink-0 motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5 lg:size-12"
    >
      {tool === "suggest" ? (
        <>
          <g transform="rotate(-12 25 28)">
            <rect x="8" y="7" width="31" height="40" rx="6" opacity=".32" />
          </g>
          <rect x="13" y="10" width="31" height="38" rx="6" />
          <path
            d="M20 19h15m-15 6h10m-10 6h6"
            fill="none"
            className="stroke-on-fill"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <g transform="rotate(38 39 35)">
            <path
              d="M35 26a4 4 0 0 1 8 0v17l-4 6-4-6Z"
              strokeWidth="2.5"
              className="stroke-surface"
            />
            <path d="M35 29h8" className="stroke-surface" strokeWidth="2" />
          </g>
        </>
      ) : tool === "cleanup" ? (
        <>
          <path d="M5 15a5 5 0 0 1 5-5h12l6 6h14a5 5 0 0 1 5 5v19H5Z" opacity=".55" />
          <rect x="11" y="19" width="31" height="21" rx="3" className="fill-on-fill" />
          <path d="M9 27a5 5 0 0 1 5-4h34q6 0 4 6l-4 14a6 6 0 0 1-6 4H10q-7 0-5-7Z" />
          <path d="M16 31h12" className="stroke-on-fill" strokeWidth="2.5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path
            d="M15 37 28 13l14 24Z"
            stroke="currentColor"
            strokeWidth="4"
            fill="none"
            strokeLinejoin="round"
            opacity=".55"
          />
          <circle cx="28" cy="13" r="9" />
          <circle cx="14" cy="39" r="10" opacity=".8" />
          <circle cx="42" cy="39" r="10" />
          <circle cx="42" cy="39" r="3.5" className="fill-on-fill" />
        </>
      )}
    </svg>
  );
}

export function OrganizeBar({
  data,
  searching,
  open,
  searchHeader,
}: {
  data: LibraryData;
  searching: boolean;
  searchHeader: ReactNode;
  open: (tool: LibraryTool) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const matched = useMemo(() => data.bookmarks.filter((b) => b.topicNames?.length).length, [data]);
  const help = data.topics?.length
    ? t("topics_coverage", {
        matched: formatNumber(matched),
        total: formatNumber(data.bookmarks.length),
      })
    : t("organize_help");
  return (
    <section
      aria-label={t("organize_library")}
      className={searchHeader ? "border-b border-line pb-3" : "mb-4 md:mb-7"}
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        {searchHeader ?? (
          <div className="hidden min-w-0 md:block">
            <h1 className="text-display font-bold leading-tight">{t("organize_library")}</h1>
            <p className="mt-1.5 text-body text-faint">{help}</p>
          </div>
        )}
        <button
          type="button"
          aria-controls="organize-tools"
          aria-expanded={expanded}
          className={`flex w-full items-center gap-2 rounded-lg bg-accent-soft/70 px-3 py-2.5 text-caption font-semibold text-accent-text hover:bg-accent-soft md:w-auto md:max-w-[45%] ${searching ? "" : "md:hidden"}`}
          onClick={() => setExpanded((v) => !v)}
        >
          <Icon name="sparkles" size={18} className="shrink-0" />
          <span className="min-w-0 flex-1 text-start">{t("organize_library")}</span>
          <Icon
            name="chevron-right"
            className={expanded ? "shrink-0 -rotate-90" : "shrink-0 rotate-90"}
          />
        </button>
      </div>
      <div
        id="organize-tools"
        className={`mt-2 grid-cols-1 gap-2 md:mt-4 md:grid-cols-3 md:gap-3 ${expanded ? "grid" : "hidden"} ${searching ? "" : "md:grid"}`}
      >
        {tools.map(([tool, label, detail, tone]) => (
          <button
            key={tool}
            type="button"
            aria-haspopup="dialog"
            aria-label={t(label)}
            aria-describedby={detail}
            className={`group flex min-w-0 items-center gap-3 rounded-xl border organize-action px-3 py-2.5 text-start transition-colors  md:flex-col md:items-start lg:flex-row lg:items-center lg:py-4 xl:px-4 ${tone}`}
            onClick={() => open(tool)}
          >
            <ToolMark tool={tool} />
            <span className="min-w-0 flex-1 break-words">
              <span className="block text-body font-semibold text-ink xl:text-lead">
                {t(label)}
              </span>
              <span id={detail} className="mt-0.5 block text-caption text-muted">
                {t(detail)}
              </span>
            </span>
            <Icon name="chevron-right" className="shrink-0 text-faint max-xl:md:hidden" />
          </button>
        ))}
      </div>
    </section>
  );
}
