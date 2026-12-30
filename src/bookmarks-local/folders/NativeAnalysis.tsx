import { Icon } from "../../components/icons";
import { formatNumber, t } from "../../i18n";
import type { CollectionAnalysis } from "./collection-analysis";

export function NativeSteps({ step }: { step: 1 | 2 | 3 | 4 }) {
  const labels = [t("native_analysis"), t("native_choose"), t("native_review"), t("native_done")];
  return (
    <ol
      aria-label={t("native_collections_title")}
      className="mb-4 flex shrink-0 items-start gap-1 border-b border-line pb-4 text-label sm:mb-5 sm:items-center sm:text-caption"
    >
      {labels.map((label, i) => {
        const current = i + 1 === step,
          done = i + 1 < step;
        return (
          <li
            key={i}
            aria-current={current ? "step" : undefined}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center sm:last:flex-initial sm:flex-row sm:gap-2 sm:text-start"
          >
            <span
              aria-hidden="true"
              className={
                "grid h-6 w-6 shrink-0 place-items-center rounded-full text-label font-semibold tabular-nums " +
                (current
                  ? "bg-brand-cta text-cta-ink"
                  : done
                    ? "bg-segment-on text-segment-on-ink"
                    : "bg-raised text-muted")
              }
            >
              {done ? <Icon name="check" size={14} /> : formatNumber(i + 1)}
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
                  "absolute start-[calc(50%+1.25rem)] top-3 h-px w-[calc(100%-2.25rem)] sm:static sm:me-1 sm:w-auto sm:min-w-3 sm:flex-1 " +
                  (done ? "bg-link/60" : "bg-line")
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
    <section aria-label={t("native_benchmark")} className="space-y-3 text-caption">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <h3 className="text-heading font-semibold">{t("native_benchmark")}</h3>
        {tested > 0 && <span className="text-muted">{t("native_hits")}</span>}
      </div>
      {tested ? (
        <>
          {scores.map(([label, hits], i) => (
            <div key={label} className="space-y-1.5">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
                <span className="me-auto min-w-0 break-words font-medium">{label}</span>
                <bdi dir="ltr" className="text-muted">
                  {formatNumber(hits)} / {formatNumber(tested)}
                </bdi>
                <bdi
                  className={
                    "min-w-14 text-end text-lead font-semibold " + (i ? "text-ink" : "text-link")
                  }
                >
                  {formatNumber(hits / tested, { style: "percent", maximumFractionDigits: 1 })}
                </bdi>
              </div>
              <progress
                aria-label={label}
                className={"folder-score block h-2 w-full " + (i ? "text-faint" : "text-link")}
                value={hits}
                max={tested}
              />
            </div>
          ))}
          <details className="group text-muted">
            <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1.5 rounded-md font-medium text-link hover:underline">
              <Icon
                name="chevron-right"
                size={14}
                className="group-open:rotate-90 rtl:group-open:-rotate-90"
              />
              {t("native_details")}
            </summary>
            <p className="mt-1 rounded-lg bg-canvas p-3">{t("native_benchmark_hint")}</p>
          </details>
        </>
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
    [t("organize_analyzed"), analysis.bookmarks],
    [t("bookmarks_folders_nav_label"), analysis.folders],
    [t("native_singletons"), analysis.singletons],
    [t("cleanup_empty"), analysis.emptyFolders],
  ] as const;
  return (
    <div className="space-y-5 pb-4">
      <p className="text-muted">{t("native_collections_intro")}</p>
      {!available && (
        <p
          role="status"
          className="flex items-start gap-2.5 rounded-lg bg-segment-on px-4 py-3 text-segment-on-ink"
        >
          <Icon name="info" className="mt-0.5 shrink-0" />
          {t("native_no_groups")}
        </p>
      )}
      <dl className="grid grid-cols-2 gap-y-4 rounded-xl bg-canvas py-4 sm:grid-cols-4">
        {metrics.map(([label, value]) => (
          <div
            key={label}
            className="flex min-w-0 flex-col gap-1 break-words px-3 even:border-s sm:[&:not(:first-child)]:border-s"
          >
            <dt className="text-caption text-muted">{label}</dt>
            <dd className="order-first text-title font-semibold tracking-tight tabular-nums sm:text-display">
              {formatNumber(value)}
            </dd>
          </div>
        ))}
      </dl>
      <Benchmark {...analysis.benchmark} />
      <p className="flex flex-wrap items-center gap-1.5 text-label text-muted">
        <Icon name="clock" size={14} />
        <span>{t("native_scan_time")}</span>
        <span className="font-medium tabular-nums text-ink">
          {formatNumber(analysis.elapsedMs, { maximumFractionDigits: 1 })}
        </span>
      </p>
    </div>
  );
}
