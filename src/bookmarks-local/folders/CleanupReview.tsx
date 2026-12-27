import { useMemo, useState } from "react";
import { FOCUS } from "../../bookmarks/components";
import { Icon } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { formatNumber, t } from "../../i18n";
import { learnedFolderNames } from "../../lib/bookmarks/db";
import type { LibraryData } from "../library-data";
import { analyzeCleanup, type CleanupSuggestion } from "./cleanup";
import { applyCleanup, undoCleanup, type CleanupReceipt } from "./cleanup-apply";
import { planCleanup } from "./cleanup-plan";
import { useFolderScan } from "./useFolderScan";

const groups = ["merge", "single", "empty"] as const;
const pageSize = 24;

async function scan(data: LibraryData, checkpoint: () => Promise<void>) {
  const names = await learnedFolderNames();
  return analyzeCleanup(data, t, names, checkpoint);
}

export function CleanupReview({
  snapshot,
  onChange,
}: {
  snapshot: LibraryData;
  onChange: () => void;
}) {
  const result = useFolderScan(snapshot, scan);
  if (!Array.isArray(result))
    return (
      <p className="p-6 text-body text-muted" role="status">
        {t(result === "failed" ? "organize_failed" : "organize_scanning")}
      </p>
    );
  return <Review data={snapshot} rows={result} onChange={onChange} />;
}

function Review({
  data,
  rows,
  onChange,
}: {
  data: LibraryData;
  rows: CleanupSuggestion[];
  onChange: () => void;
}) {
  const [active, setActive] = useState(
    () => groups.find((k) => rows.some((r) => r.kind === k)) ?? "merge",
  );
  const [limit, setLimit] = useState(pageSize);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(rows.map((row) => row.source)),
  );
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<CleanupReceipt>();
  const buckets = useMemo(() => {
    const folders = new Map(data.folders.map((f) => [f.id, f]));
    const items = rows.map((row) => {
      const first = folders.get(row.source)!;
      const sources = [
        first,
        ...("companions" in row ? row.companions.map((id) => folders.get(id)!) : []),
      ];
      const target =
        "name" in row
          ? folders.get(first.parentId)!.path + " / " + row.name
          : "target" in row
            ? folders.get(row.target)!.path
            : "";
      const text = [...sources.map((f) => f.path), target].join(" ").toLocaleLowerCase();
      return { row, sources, target, text };
    });
    const parents = new Set(data.folders.map((f) => f.parentId));
    const used = new Set(items.flatMap((item) => item.sources.map((f) => f.id)));
    const unchanged = data.folders.filter(
      (f) => f.depth > 0 && f.count === 1 && !parents.has(f.id) && !used.has(f.id),
    ).length;
    return {
      unchanged,
      merge: items.filter((r) => r.row.kind === "merge"),
      single: items.filter((r) => r.row.kind === "single"),
      empty: items.filter((r) => r.row.kind === "empty"),
    };
  }, [data, rows]);
  const group = buckets[active];
  const query = filter.trim().toLocaleLowerCase();
  const visible = query ? group.filter((item) => item.text.includes(query)) : group;
  const chosen = rows.filter((row) => selected.has(row.source));
  async function apply() {
    if (busy || !chosen.length) return;
    setBusy(true);
    setError("");
    try {
      const plan = planCleanup(data, rows, selected);
      if (plan.removesEmpty && !confirmEmpty) {
        setConfirmEmpty(true);
        return;
      }
      setReceipt(await applyCleanup(plan.operations));
      setConfirmEmpty(false);
      onChange();
    } catch {
      setError(t("folders_failed"));
    } finally {
      setBusy(false);
    }
  }
  async function undo() {
    if (!receipt || busy) return;
    setBusy(true);
    setError("");
    try {
      await undoCleanup(receipt);
      setReceipt(undefined);
      onChange();
    } catch {
      setError(t("folders_failed"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="flex min-h-0 flex-col overflow-y-auto px-5 text-body md:px-7">
      <p className="pt-4 text-muted">{t("cleanup_intro")}</p>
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
              setActive(k);
              setFilter("");
              setLimit(pageSize);
            }}
          >
            {t(`cleanup_${k}`)} · {formatNumber(buckets[k].length)}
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
              setFilter(e.target.value);
              setLimit(pageSize);
            }}
          />
        )}
      </div>
      <div key={active + query} className="min-h-24 overflow-y-auto pb-4">
        {!visible.length ? (
          <p
            role="status"
            className="rounded-xl border border-line bg-surface px-5 py-8 text-center text-muted"
          >
            {t(query ? "folders_none" : "cleanup_none")}
          </p>
        ) : (
          <ul className="space-y-3">
            {visible.slice(0, limit).map(({ row, sources, target }) => (
              <li
                key={row.source}
                className="overflow-hidden rounded-xl border border-line bg-surface"
              >
                <div className="space-y-2 px-4 py-3">
                  <label className="flex items-center gap-2 text-caption font-medium">
                    <input
                      type="checkbox"
                      checked={selected.has(row.source)}
                      disabled={!!receipt || busy}
                      onChange={() => {
                        setSelected((current) => {
                          const next = new Set(current);
                          if (next.has(row.source)) next.delete(row.source);
                          else next.add(row.source);
                          return next;
                        });
                      }}
                    />
                    {t("cleanup_select")}
                  </label>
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
                  <p className="text-caption text-muted">{t(`cleanup_${row.reason}`)}</p>
                  {"related" in row && row.related && (
                    <p className="text-caption text-muted">
                      {t("cleanup_related")} ·{" "}
                      <bdi className="text-ink">{row.related.join(" · ")}</bdi>
                    </p>
                  )}
                  {"clues" in row && (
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
        <p className="me-auto text-caption text-muted">{t("cleanup_skipped")}</p>
        {receipt ? (
          <Button disabled={busy} onClick={() => void undo()}>
            {t("bookmarks_toast_undo")}
          </Button>
        ) : (
          <Button variant="primary" disabled={busy || !chosen.length} onClick={() => void apply()}>
            {confirmEmpty ? t("cleanup_confirm_apply") : t("cleanup_apply")}
          </Button>
        )}
      </div>
    </section>
  );
}
