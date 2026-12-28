import { useEffect, useMemo, useState } from "react";
import { FOCUS } from "../../bookmarks/components";
import { Icon } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { formatNumber, t } from "../../i18n";
import { learnedFolderNames } from "../../lib/bookmarks/db";
import type { LibraryData } from "../library-data";
import { reviewCleanup, type ReviewRow } from "./cleanup";
import { applyCleanup, finishCleanup } from "./cleanup-apply";
import { readCleanupReceipt, type CleanupReceipt } from "./cleanup-receipt";
import { planCleanup } from "./cleanup-plan";
import { useFolderScan } from "./useFolderScan";

const groups = ["merge", "single", "semantic", "empty"] as const;
type Group = (typeof groups)[number];
const pageSize = 24;

async function scan(data: LibraryData, checkpoint: () => Promise<void>) {
  const names = await learnedFolderNames();
  return reviewCleanup(data, t, names, checkpoint);
}

export function CleanupReview({
  snapshot,
  onChange,
}: {
  snapshot: LibraryData;
  onChange: () => void;
}) {
  const result = useFolderScan(snapshot, scan);
  // The library can refresh more than once after a native batch. Preserve
  // the user's tab across rescans, but never carry approvals into new rows.
  const [tab, setTab] = useState<Group>();
  const [receipt, setReceipt] = useState<CleanupReceipt | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const load = () =>
      void readCleanupReceipt().then(
        (saved) => {
          if (active) setReceipt(saved);
        },
        () => {
          if (active) setError(t("folders_failed"));
        },
      );
    load();
    return () => {
      active = false;
    };
  }, []);
  async function run(action: () => Promise<CleanupReceipt | null>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setReceipt(await action());
      onChange();
    } catch (reason) {
      const code = reason instanceof Error ? reason.message : "";
      setError(
        t(
          code === "pending"
            ? "folders_pending"
            : code === "stale"
              ? "folders_stale"
              : "folders_failed",
        ),
      );
      try {
        setReceipt(await readCleanupReceipt());
      } catch {
        setReceipt(undefined);
      }
    } finally {
      setBusy(false);
    }
  }
  async function finish(undo: boolean) {
    if (!receipt) return;
    await run(async () => {
      await finishCleanup(receipt, undo);
      return null;
    });
  }

  if (receipt)
    return (
      <section className="space-y-4 p-6">
        <p role="status">{t("cleanup_done")}</p>
        {error && (
          <p role="alert" className="text-danger-ink">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={() => void finish(true)}>
            {t("bookmarks_toast_undo")}
          </Button>
          <Button disabled={busy} variant="primary" onClick={() => void finish(false)}>
            {t("folders_keep")}
          </Button>
        </div>
      </section>
    );
  if (!Array.isArray(result) || receipt === undefined)
    return (
      <p className="p-6 text-body text-muted" role={error ? "alert" : "status"}>
        {error || t(result === "failed" ? "organize_failed" : "organize_scanning")}
      </p>
    );
  return (
    <Review
      data={snapshot}
      rows={result}
      tab={tab}
      setActive={setTab}
      busy={busy}
      error={error}
      apply={(chosen) =>
        void run(() =>
          applyCleanup(
            planCleanup(snapshot, chosen, new Set(chosen.map((row) => row.source))).operations,
            snapshot,
          ),
        )
      }
    />
  );
}

function Review({
  data,
  rows,
  tab,
  setActive,
  busy,
  error,
  apply,
}: {
  data: LibraryData;
  rows: ReviewRow[];
  tab: Group | undefined;
  setActive: (tab: Group) => void;
  busy: boolean;
  error: string;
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
  const buckets = useMemo(() => {
    const folders = new Map(data.folders.map((f) => [f.id, f]));
    const items = rows.flatMap((row) => {
      const first = folders.get(row.source);
      if (!first) return [];
      const sources = [
        first,
        ...("companions" in row
          ? row.companions.flatMap((id) => {
              const folder = folders.get(id);
              return folder ? [folder] : [];
            })
          : []),
      ];
      const parent = first.parentId ? folders.get(first.parentId) : undefined;
      const target =
        "name" in row
          ? (parent?.path ?? first.path) + " / " + row.name
          : "target" in row
            ? (folders.get(row.target)?.path ?? "")
            : "";
      const text = [
        ...sources.map((f) => f.path),
        target,
        row.kind === "semantic" ? (row.topic ?? t("semantic_wait")) : "",
      ]
        .join(" ")
        .toLocaleLowerCase();
      return [{ row, sources, target, text }];
    });
    const parents = new Set(data.folders.map((f) => f.parentId));
    const used = new Set(
      items
        .filter((item) => item.row.kind !== "semantic")
        .flatMap((item) => item.sources.map((f) => f.id)),
    );
    const unchanged = data.folders.filter(
      (f) => f.depth > 0 && f.count === 1 && !parents.has(f.id) && !used.has(f.id),
    ).length;
    return {
      unchanged,
      semantic: items.filter((item) => item.row.kind === "semantic"),
      classified: items.filter((item) => item.row.kind === "semantic" && item.row.topic).length,
      merge: items.filter((r) => r.row.kind === "merge"),
      single: items.filter((r) => r.row.kind === "single"),
      empty: items.filter((r) => r.row.kind === "empty"),
    };
  }, [data, rows]);
  const suggestionCount = (k: (typeof groups)[number]) =>
    k === "semantic" ? buckets.classified : buckets[k].length;
  // Show uncertain topics first only when no group has a suggestion.
  const active =
    tab ??
    groups.find((k) => suggestionCount(k) > 0) ??
    (buckets.semantic.length ? "semantic" : "merge");
  const group = buckets[active];
  const query = filter.trim().toLocaleLowerCase();
  const visible = query ? group.filter((item) => item.text.includes(query)) : group;
  const shown = visible.slice(0, limit);
  // Approval is scoped to the actual page of results. Hidden rows never
  // enter the plan, even during a refresh with a previously selected ID.
  const chosen = shown.filter(
    (item) => item.row.kind !== "semantic" && selected.has(item.row.source),
  );
  const bookmarks = chosen.reduce(
    (total, item) => total + item.sources.reduce((sum, f) => sum + f.totalCount, 0),
    0,
  );
  const removed = chosen.filter((item) => !("name" in item.row)).length;
  function submit() {
    if (!chosen.length || busy) return;
    if (removed && !confirmEmpty) {
      setConfirmEmpty(true);
      return;
    }
    setConfirmEmpty(false);
    apply(chosen.map((item) => item.row));
  }
  return (
    <section className="flex min-h-0 flex-col overflow-y-auto px-5 text-body md:px-7">
      <p className="pt-4 text-muted">
        {t(active === "semantic" ? "semantic_intro" : "cleanup_intro")}
      </p>
      <div
        className="flex flex-wrap items-center gap-2 py-4"
        role="group"
        aria-label={t("cleanup_title")}
      >
        {groups.map((k) => (
          <Button
            size="sm"
            variant={active === k ? "primary" : "secondary"}
            key={k}
            aria-pressed={active === k}
            onClick={() => {
              select(new Set());
              setActive(k);
              setFilter("");
              setLimit(pageSize);
            }}
          >
            {t(k === "semantic" ? "semantic_tab" : `cleanup_${k}`)} ·{" "}
            {formatNumber(suggestionCount(k))}
          </Button>
        ))}
        {group.length > 8 && (
          <input
            type="search"
            aria-label={t("folders_filter")}
            placeholder={t("folders_filter")}
            className={
              "ms-auto h-8 min-w-0 max-w-full rounded-lg border border-line-strong bg-surface px-3 text-caption " +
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
      {active !== "semantic" && shown.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              select(
                chosen.length === shown.length
                  ? new Set()
                  : new Set(shown.map((item) => item.row.source)),
              )
            }
          >
            {t(chosen.length === shown.length ? "bookmarks_bulk_clear" : "cleanup_visible")}
          </Button>
        </div>
      )}
      <div key={active + query} className="min-h-24 overflow-y-auto pb-4">
        {!visible.length ? (
          <p
            role="status"
            className="rounded-xl border border-line bg-surface px-5 py-8 text-center text-muted"
          >
            {t(query ? "folders_none" : active === "semantic" ? "semantic_none" : "cleanup_none")}
          </p>
        ) : (
          <ul className="space-y-3">
            {shown.map(({ row, sources, target }) => (
              <li
                key={row.source}
                className="overflow-hidden rounded-xl border border-line bg-surface"
              >
                <div className="space-y-2 px-4 py-3">
                  {row.kind !== "semantic" && (
                    <label className="flex items-center gap-2 text-caption font-medium">
                      <input
                        type="checkbox"
                        checked={selected.has(row.source)}
                        disabled={busy}
                        aria-label={
                          t("cleanup_select") + " · " + sources.map((f) => f.path).join(", ")
                        }
                        onChange={() => {
                          const next = new Set(selected);
                          if (next.has(row.source)) next.delete(row.source);
                          else next.add(row.source);
                          select(next);
                        }}
                      />
                      {t("cleanup_select")}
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
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line bg-raised px-4 py-3">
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
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line py-3">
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
    </section>
  );
}
