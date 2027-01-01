import { useMemo, useState, type ReactNode } from "react";
import { FOCUS } from "../../bookmarks/components";
import { Icon } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { formatNumber, t } from "../../i18n";
import type { LibraryData } from "../library-data";
import type { ReviewRow } from "./cleanup";
import type { MixedGroup } from "./mixed-groups";
import { MixedReview } from "./MixedReview";
import type { NativeCollection } from "./native-collections";
import { NativeCollections, NativeSteps } from "./NativeCollections";
import type { CollectionScan } from "./collection-analysis";
import { SmartCollections } from "./SmartCollections";
import { useCleanupReview } from "./useCleanupReview";
import { cleanupBuckets, cleanupSelection } from "./cleanup-buckets";

const groups = ["merge", "single", "native", "semantic", "empty", "smart", "mixed"] as const;
const labels = {
  merge: "cleanup_merge",
  single: "cleanup_single",
  semantic: "semantic_tab",
  empty: "cleanup_empty",
  native: "native_collections_title",
  mixed: "mixed_title",
  smart: "smart_collections_title",
} as const;
const groupIcons = {
  merge: "copy",
  single: "bookmark",
  native: "folder-move",
  mixed: "folder",
  semantic: "sparkles",
  empty: "folder",
  smart: "link",
} as const;
const introductions = {
  smart: "smart_collections_intro",
  semantic: "semantic_intro",
} as const;
type Group = (typeof groups)[number];
// The library’s Group folders shortcut should start with actionable groups.
// Keep empty-folder removal available only as an explicit choice there.
const groupingOrder: readonly Group[] = ["native", "mixed", "merge", "single", "smart", "semantic"];
const pageSize = 24;

type PreviewTopics = (keywords: ReadonlyMap<string, string>) => void;

export function CleanupReview({
  snapshot,
  onChange,
  previewTopics,
  preferNative = false,
}: {
  preferNative?: boolean;
  snapshot: LibraryData;
  onChange: () => void;
  previewTopics: PreviewTopics;
}) {
  const { result, receipt, busy, error, clearError, finish, applyNative, applyMixed, apply } =
    useCleanupReview(snapshot, onChange);
  // The library can refresh more than once after a native batch. Preserve
  // the user's tab across rescans, but never carry approvals into new rows.
  const [tab, setTab] = useState<Group>();
  if (receipt)
    return (
      <section className="min-h-0 space-y-5 overflow-y-auto p-4 sm:p-6">
        {receipt.native && (
          <>
            <NativeSteps step={4} />
            <dl className="grid grid-cols-2 gap-4 rounded-xl bg-canvas p-4 sm:p-5">
              {(
                [
                  ["native_new_folders", receipt.created.length],
                  ["native_moving", receipt.moved.length],
                ] as const
              ).map(([key, count]) => (
                <div className="min-w-0 break-words" key={key}>
                  <dt className="text-caption text-muted">{t(key)}</dt>
                  <dd className="mt-1 text-title font-semibold tracking-tight tabular-nums">
                    {formatNumber(count)}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
        <p role="status" className="flex items-start gap-2.5">
          <Icon name="check" size={18} className="mt-0.5 shrink-0 text-success" />
          {t("cleanup_done")}
        </p>
        {error && (
          <p role="alert" className="text-danger-ink">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button
            leadingIcon={<Icon name="rotate-ccw" />}
            disabled={busy}
            onClick={() => void finish(true)}
          >
            {t("bookmarks_toast_undo")}
          </Button>
          <Button disabled={busy} variant="primary" onClick={() => void finish(false)}>
            {t("folders_keep")}
          </Button>
        </div>
      </section>
    );
  if (result === null || result === "failed" || receipt === undefined)
    return (
      <p className="p-6 text-body text-muted" role={error ? "alert" : "status"}>
        {error || t(result === "failed" ? "organize_failed" : "organize_scanning")}
      </p>
    );
  return (
    <Review
      data={snapshot}
      scanResult={result}
      preferNative={preferNative}
      tab={tab}
      setActive={(next) => {
        clearError();
        setTab(next);
      }}
      busy={busy}
      error={error}
      previewTopics={previewTopics}
      applyNative={applyNative}
      applyMixed={applyMixed}
      apply={apply}
    />
  );
}

function Review({
  data,
  scanResult,
  preferNative,
  tab,
  setActive,
  busy,
  error,
  previewTopics,
  applyNative,
  applyMixed,
  apply,
}: {
  data: LibraryData;
  scanResult: CollectionScan;
  preferNative: boolean;
  tab: Group | undefined;
  setActive: (tab: Group) => void;
  busy: boolean;
  error: string;
  previewTopics: PreviewTopics;
  applyMixed: (chosen: readonly MixedGroup[]) => void;
  applyNative: (chosen: readonly NativeCollection[]) => void;
  apply: (chosen: ReviewRow[]) => void;
}) {
  const [limit, setLimit] = useState(pageSize);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  function select(ids: ReadonlySet<string>) {
    setSelected(ids);
    setConfirmEmpty(false);
  }
  const buckets = useMemo(
    () => cleanupBuckets(data.folders, scanResult, t("semantic_wait")),
    [data.folders, scanResult],
  );
  const suggestionCount = (k: Group) => {
    if (k === "mixed") return scanResult.mixed.length;
    return k === "semantic" ? buckets.classified : buckets[k].length;
  };
  const tabs = groups.filter((k) => (k !== "smart" && k !== "mixed") || suggestionCount(k) > 0);
  // An explicit tab always wins, including the empty Chrome analysis.
  const order = preferNative ? groupingOrder : tabs;
  const active =
    (tab && tabs.includes(tab) ? tab : undefined) ??
    order.find((k) => suggestionCount(k) > 0) ??
    (preferNative ? "native" : buckets.semantic.length ? "semantic" : "merge");
  // A stable rail keeps the different kinds of cleanup separate from the
  // approval steps. Every category is still reachable in a narrow panel.
  const layout = (children: ReactNode) => (
    <section className="flex min-h-0 flex-col overflow-y-auto text-body md:flex-row">
      <div
        role="group"
        aria-label={t("cleanup_title")}
        className="grid shrink-0 grid-cols-2 gap-1 border-b border-line bg-canvas/70 p-2 sm:grid-cols-3 md:flex md:w-52 md:flex-col md:overflow-y-auto md:border-b-0 md:border-e md:px-2.5 md:py-4"
      >
        {tabs.map((k) => (
          <Button
            size="sm"
            variant="ghost"
            className={
              "!h-auto min-h-8 min-w-0 max-w-full !justify-start !whitespace-normal !px-2 py-1.5 text-start md:min-h-10 md:!gap-2 md:!px-2.5 " +
              (active === k
                ? "bg-segment-on !font-semibold !text-segment-on-ink enabled:hover:!bg-segment-on"
                : "!text-muted enabled:hover:!text-ink")
            }
            aria-label={t(labels[k]) + " · " + formatNumber(suggestionCount(k))}
            aria-controls="cleanup-proposals"
            key={k}
            disabled={busy}
            aria-pressed={active === k}
            onClick={() => {
              if (k === active) return;
              select(new Set());
              setActive(k);
              setFilter("");
              setLimit(pageSize);
            }}
          >
            <Icon name={groupIcons[k]} className="hidden shrink-0 md:block" />
            <span className="min-w-0 break-words">{t(labels[k])}</span>
            <span
              className={
                "ms-auto min-w-5 shrink-0 rounded-md px-1 text-center text-label tabular-nums " +
                (active === k
                  ? "bg-surface/80"
                  : suggestionCount(k)
                    ? "bg-line/60 text-ink"
                    : "text-faint")
              }
            >
              {formatNumber(suggestionCount(k))}
            </span>
          </Button>
        ))}
      </div>
      <div
        id="cleanup-proposals"
        className="flex min-h-0 min-w-0 flex-auto flex-col overflow-y-auto px-4 pt-4 sm:px-6 sm:pt-5 md:min-h-[min(23rem,60vh)]"
      >
        {active !== "native" && active !== "mixed" && (
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 basis-64 text-muted">
              {t(
                active === "smart" || active === "semantic"
                  ? introductions[active]
                  : "cleanup_intro",
              )}
            </p>
            {active !== "smart" && buckets[active].length > 8 && (
              <input
                type="search"
                aria-label={t("folders_filter")}
                placeholder={t("folders_filter")}
                className={
                  "h-9 w-full min-w-0 max-w-full rounded-lg border border-line-strong bg-surface px-3 text-caption sm:w-48 " +
                  FOCUS
                }
                value={filter}
                onChange={(e) => {
                  select(new Set());
                  setFilter(e.target.value);
                  setLimit(pageSize);
                }}
              />
            )}
          </div>
        )}
        {children}
      </div>
    </section>
  );
  // Switching panels unmounts their approvals. A keyword selection
  // can never enter a Chrome cleanup planner.
  if (active === "mixed")
    return layout(
      <MixedReview
        groups={scanResult.mixed}
        folders={buckets.folders}
        bookmarks={data.bookmarks}
        busy={busy}
        error={error}
        apply={applyMixed}
      />,
    );
  if (active === "native")
    return layout(
      <NativeCollections
        analysis={scanResult.analysis}
        collections={buckets.native}
        folders={buckets.folders}
        busy={busy}
        error={error}
        apply={applyNative}
      />,
    );
  if (active === "smart")
    return layout(
      <SmartCollections
        collections={buckets.smart}
        folders={buckets.folders}
        busy={busy}
        previewTopics={previewTopics}
      />,
    );
  const group = buckets[active];
  const { query, visible, shown, selectable, picked, keywords, chosen, bookmarks, removed } =
    cleanupSelection(group, filter, limit, selected);
  function submit() {
    if (!chosen.length || busy) return;
    if (removed && !confirmEmpty) {
      setConfirmEmpty(true);
      return;
    }
    setConfirmEmpty(false);
    apply(chosen.map((item) => item.row));
  }
  return layout(
    <>
      {selectable.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              select(
                picked.length === selectable.length
                  ? new Set()
                  : new Set(selectable.map((item) => item.row.source)),
              )
            }
          >
            {t(picked.length === selectable.length ? "bookmarks_bulk_clear" : "cleanup_visible")}
          </Button>
        </div>
      )}
      <div key={active + query} className="min-h-24 flex-auto overflow-y-auto pb-4">
        {!visible.length ? (
          <p role="status" className="rounded-xl bg-canvas px-5 py-8 text-center text-muted">
            {t(query ? "folders_none" : active === "semantic" ? "semantic_none" : "cleanup_none")}
          </p>
        ) : (
          <ul className="space-y-3">
            {shown.map(({ row, sources, target }) => (
              <li
                key={row.source}
                className={
                  "overflow-hidden rounded-xl border " +
                  (selected.has(row.source)
                    ? "border-link/60 bg-segment-on/30"
                    : "border-line bg-surface")
                }
              >
                <div className="space-y-2 px-4 py-3">
                  {(row.kind !== "semantic" || row.keyword) && (
                    <label className="flex cursor-pointer items-center gap-2.5 text-caption font-medium">
                      <input
                        className="h-4 w-4 shrink-0"
                        type="checkbox"
                        checked={selected.has(row.source)}
                        disabled={busy}
                        aria-label={[
                          row.keyword ? t("folders_context") : t("cleanup_select"),
                          row.keyword,
                          sources.map((f) => f.path).join(", "),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                        onChange={() => {
                          const next = new Set(selected);
                          if (next.has(row.source)) next.delete(row.source);
                          else next.add(row.source);
                          select(next);
                        }}
                      />
                      {row.keyword ? (
                        <span className="min-w-0 break-words">
                          {t("folders_context")} · <bdi className="text-link">{row.keyword}</bdi>
                        </span>
                      ) : (
                        t("cleanup_select")
                      )}
                    </label>
                  )}
                  {sources.map((f) => (
                    <div key={f.id} className="flex items-center gap-2 font-medium">
                      <Icon name="folder" className="shrink-0 text-link" />
                      <bdi className="min-w-0 break-words">{f.path}</bdi>
                      {f.count > 0 && (
                        <span className="ms-auto flex shrink-0 items-center gap-1 text-caption text-muted">
                          <Icon name="bookmark" size={14} />
                          {formatNumber(f.count)}
                        </span>
                      )}
                    </div>
                  ))}
                  {row.kind === "semantic" ? (
                    <div className="flex flex-wrap items-center gap-2 text-caption text-muted">
                      {row.topic && (
                        <>
                          <span>{t("semantic_topic")}</span>
                          <strong className="break-words rounded-md bg-segment-on px-2 py-1 text-body text-segment-on-ink">
                            {row.topic}
                          </strong>
                        </>
                      )}
                      <span className={row.topic ? "ms-auto" : ""}>
                        {t(`semantic_${row.reason}`)}
                      </span>
                    </div>
                  ) : (
                    <p className="text-caption text-muted">{t(`cleanup_${row.reason}`)}</p>
                  )}
                  {"related" in row && row.related && (
                    <p className="text-caption text-muted">
                      {t("cleanup_related")} ·{" "}
                      <bdi className="text-ink">{row.related.join(" · ")}</bdi>
                    </p>
                  )}
                  {"clues" in row && row.clues.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-caption">
                      <span className="me-1 text-muted">{t("cleanup_clues")}</span>
                      {row.clues.map((clue) => (
                        <span
                          key={clue}
                          className="rounded-md bg-segment-on px-2 py-1 text-segment-on-ink"
                        >
                          {t(clue === "host" ? "cleanup_site_clue" : `cleanup_${clue}_clue`)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {target && (
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line bg-canvas/70 px-4 py-3">
                    <span className="text-caption text-muted">
                      {t(
                        "name" in row
                          ? "cleanup_combine"
                          : row.kind === "merge"
                            ? "cleanup_merge_into"
                            : "cleanup_move_to",
                      )}
                    </span>
                    <bdi className="min-w-0 break-words font-semibold text-link">{target}</bdi>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {visible.length > limit && (
          <Button className="mt-3" onClick={() => setLimit(limit + pageSize)}>
            {t("cleanup_more")}
          </Button>
        )}
      </div>
      {!!chosen.length && (
        <details className="my-2 max-h-36 overflow-y-auto text-caption">
          <summary className="cursor-pointer font-medium">
            {t("organize_selected")} · {formatNumber(chosen.length)} &nbsp;{" "}
            {t("cleanup_bookmarks_affected")} · {formatNumber(bookmarks)} &nbsp;{" "}
            {t("cleanup_removals")} · {formatNumber(removed)}
          </summary>
          <ul className="space-y-1 py-2">
            {chosen.map(({ row, sources, target }) => (
              <li key={row.source} className="break-words">
                {sources.map((f) => (
                  <div key={f.id}>
                    <bdi>{f.path}</bdi>
                    {target && (
                      <>
                        {" "}
                        → <bdi>{target}</bdi>
                      </>
                    )}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </details>
      )}
      {confirmEmpty && (
        <p role="alert" className="mb-3 rounded-xl bg-warn-soft p-3 text-warn-ink">
          {t("cleanup_confirm_empty")}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-3 text-danger-ink">
          {error}
        </p>
      )}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line py-3 [&_button]:!h-auto [&_button]:min-h-10 [&_button]:max-w-full [&_button]:!whitespace-normal [&_button]:py-2">
        <p className="me-auto text-caption text-muted">
          {active === "semantic" ? (
            <>
              {t("semantic_count")} · {formatNumber(buckets.classified)}
              <span className="ms-4">
                {t("semantic_wait")} · {formatNumber(buckets.semantic.length - buckets.classified)}
              </span>
            </>
          ) : (
            <>
              {active === "single" && (
                <span className="me-3 font-medium text-ink">
                  {t("cleanup_unchanged")} · {formatNumber(buckets.unchanged)}
                </span>
              )}
              {t("cleanup_skipped")}
            </>
          )}
        </p>
        {active === "semantic" && !!selectable.length && (
          <Button
            variant="primary"
            disabled={busy || !keywords.size}
            onClick={() => previewTopics(keywords)}
          >
            {t("folders_preview")} · {formatNumber(keywords.size)}
          </Button>
        )}
        {active !== "semantic" && (
          <Button
            variant={confirmEmpty ? "danger" : "primary"}
            disabled={busy || !chosen.length}
            onClick={submit}
          >
            {confirmEmpty ? t("cleanup_confirm_apply") : t("cleanup_apply")}
          </Button>
        )}
      </div>
    </>,
  );
}
