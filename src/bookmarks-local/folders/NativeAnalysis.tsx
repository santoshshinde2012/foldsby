import { Icon } from "../../components/icons";
import { formatNumber, t } from "../../i18n";
import type { CollectionAnalysis } from "./collection-analysis";

export function NativeSteps({ step }: { step: 1 | 2 | 3 | 4 }) {
  const labels = [t("native_analysis"), t("native_choose"), t("native_review"), t("native_done")];
  return (
    <ol
      aria-label={t("native_collections_title")}
      className="mb-4 flex shrink-0 items-start justify-between gap-1 text-caption sm:mb-5 sm:items-center"
    >
      {labels.map((label, i) => {
        const current = i + 1 === step,
          done = i + 1 < step;
        return (
          <li
            key={i}
            aria-current={current ? "step" : undefined}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-1 text-center sm:last:flex-initial sm:flex-row sm:gap-2 sm:text-start"
          >
            <span
              aria-hidden="true"
              className={
                "grid h-7 w-7 shrink-0 place-items-center rounded-full border font-semibold tabular-nums " +
                (current
                  ? "border-link bg-link text-surface"
                  : done
                    ? "border-transparent bg-segment-on text-segment-on-ink"
                    : "border-line-strong text-muted")
              }
            >
              {done ? <Icon name="check" size={15} /> : formatNumber(i + 1)}
            </span>
            <span
              className={
                "min-w-0 max-w-full break-words " +
                (current ? "font-semibold text-link" : done ? "font-medium" : "text-muted")
              }
            >
              {label}
            </span>
            {i < labels.length - 1 && (
              <span
                aria-hidden="true"
                className={
                  "absolute start-[calc(50%+1.25rem)] top-3.5 h-px w-[calc(100%-2.25rem)] sm:static sm:me-1 sm:w-auto sm:min-w-3 sm:flex-1 " +
                  (done ? "bg-link" : "bg-line-strong")
                }
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Benchmark({ tested, correct, baselineCorrect }: CollectionAnalysis["benchmark"]) {
  const scores = [
    [t("native_by_graph"), correct],
    [t("native_by_site"), baselineCorrect],
  ] as const;
  return (
    <section
      aria-label={t("native_benchmark")}
      className="rounded-xl border border-line bg-surface p-4 text-caption sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
        <h3 className="flex items-center gap-2 text-lead font-semibold">
          <Icon name="cpu" className="text-link" />
          {t("native_benchmark")}
        </h3>
        {tested > 0 && <span className="text-muted">{t("native_hits")}</span>}
      </div>
      {tested ? (
        <div className="space-y-3">
          {scores.map(([label, hits], i) => (
            <div
              key={label}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]"
            >
              <span className="break-words">{label}</span>
              <progress
                aria-label={label}
                className={
                  "folder-score col-span-2 row-start-2 h-2 w-full sm:col-span-1 sm:col-start-2 sm:row-start-1 " +
                  (i ? "text-muted" : "text-link")
                }
                value={hits}
                max={tested}
              />
              <div className="flex items-center justify-end gap-3 tabular-nums">
                <bdi dir="ltr" className="text-muted">
                  {formatNumber(hits)} / {formatNumber(tested)}
                </bdi>
                <bdi className="min-w-12 text-end font-semibold">
                  {formatNumber(hits / tested, { style: "percent", maximumFractionDigits: 1 })}
                </bdi>
              </div>
            </div>
          ))}
          <details className="group border-t border-line pt-3 text-muted">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 font-medium text-link">
              <Icon name="chevron-right" size={14} className="group-open:rotate-90" />
              {t("native_details")}
            </summary>
            <p className="mt-1">{t("native_benchmark_hint")}</p>
          </details>
        </div>
      ) : (
        <p className="text-muted">{t("native_benchmark_empty")}</p>
      )}
    </section>
  );
}

export function NativeAnalysis({
  analysis,
  available,
}: {
  analysis: CollectionAnalysis;
  available: boolean;
}) {
  const metrics = [
    [t("organize_analyzed"), analysis.bookmarks, "bookmark"],
    [t("bookmarks_folders_nav_label"), analysis.folders, "folder"],
    [t("native_singletons"), analysis.singletons, "link"],
    [t("cleanup_empty"), analysis.emptyFolders, "list"],
  ] as const;
  return (
    <div className="space-y-4 pb-4">
      <p className="text-muted">{t("native_collections_intro")}</p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {metrics.map(([label, value, icon]) => (
          <div
            key={label}
            className="relative flex min-w-0 flex-col justify-between gap-1.5 rounded-xl border border-line bg-canvas p-3"
          >
            <dt className="break-words text-caption text-muted">
              {label}
              <Icon name={icon} className="absolute bottom-4 end-3 text-muted" />
            </dt>
            <dd className="break-words pe-5 text-title font-semibold tracking-tight tabular-nums sm:text-display">
              {formatNumber(value)}
            </dd>
          </div>
        ))}
      </dl>
      <Benchmark {...analysis.benchmark} />
      <p className="flex flex-wrap items-center gap-1.5 text-caption text-muted">
        <Icon name="clock" size={14} />
        <span>{t("native_scan_time")}</span>
        <span className="rounded-md bg-raised px-1.5 font-medium tabular-nums text-ink">
          {formatNumber(analysis.elapsedMs, { maximumFractionDigits: 1 })}
        </span>
      </p>
      {!available && (
        <p role="status" className="rounded-xl bg-raised px-4 py-3">
          {t("native_no_groups")}
        </p>
      )}
    </div>
  );
}
