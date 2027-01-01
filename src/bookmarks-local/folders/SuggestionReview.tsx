import { useMemo, useState } from "react";
import { Icon } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { formatNumber, t } from "../../i18n";
import type { LibraryData } from "../library-data";
import { fields, selectNames, selectionKey, type Recommendation } from "./analysis";

interface Props {
  snapshot: LibraryData;
  rows: readonly Recommendation[];
  keys: readonly string[];
  skipped: ReadonlySet<string>;
  change: (skipped: ReadonlySet<string>) => void;
  paths: readonly { id: string; before: string; after: string }[];
  busy: boolean;
}

export function SuggestionReview({ snapshot, rows, keys, skipped, change, paths, busy }: Props) {
  const folders = useMemo(() => new Map(snapshot.folders.map((f) => [f.id, f])), [snapshot]);
  const afterPaths = useMemo(() => new Map(paths.map((path) => [path.id, path.after])), [paths]);
  const [limit, setLimit] = useState(40);
  const selected = keys.length - skipped.size;
  const ordered = useMemo(
    () => [...rows].sort((a, b) => Number(!!b.name) - Number(!!a.name)),
    [rows],
  );
  const allNames = useMemo(() => selectNames(rows, skipped), [rows, skipped]);
  const labels = {
    name: t("folders_name"),
    parentId: t("organize_location"),
    context: t("organize_keywords"),
  };
  function toggle(row: Recommendation, key: string) {
    const next = new Set(skipped);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    if (row.requiresMove && next.has(selectionKey(row.id, "parentId")))
      next.add(selectionKey(row.id, "name"));
    change(next);
  }
  return (
    <div className="min-h-0 overflow-y-auto px-4 pb-4 text-body sm:scroll-pt-24 sm:px-6 sm:pb-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 bg-surface py-3 text-caption text-muted sm:sticky sm:top-0 sm:z-10">
        <span className="flex items-center gap-1.5">
          <Icon name="bookmark" size={14} />
          {t("organize_analyzed")}
          <strong className="font-semibold tabular-nums text-ink">
            {formatNumber(snapshot.bookmarks.length)}
          </strong>
        </span>
        {!!keys.length && (
          <>
            <span role="status" className="flex flex-wrap items-center gap-1.5">
              {t("organize_selected")}
              <strong className="rounded-md bg-segment-on px-2 py-0.5 font-semibold tabular-nums text-segment-on-ink">
                {formatNumber(selected)} / {formatNumber(keys.length)}
              </strong>
            </span>
            <div className="ms-auto flex max-w-full flex-wrap gap-2">
              {allNames.size < skipped.size && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="!h-auto min-h-8 max-w-full !whitespace-normal py-1.5"
                  disabled={busy}
                  onClick={() => change(allNames)}
                >
                  {t("organize_names_all")}
                </Button>
              )}
              {selected > 0 && allNames.size > 0 && (
                <Button
                  size="sm"
                  className="!h-auto min-h-8 max-w-full !whitespace-normal py-1.5"
                  disabled={busy}
                  onClick={() => change(new Set())}
                >
                  {t("organize_all")}
                </Button>
              )}
              <Button
                size="sm"
                className="!h-auto min-h-8 max-w-full !whitespace-normal py-1.5"
                disabled={busy}
                onClick={() => change(new Set(selected ? keys : []))}
              >
                {t(selected ? "organize_clear" : "organize_all")}
              </Button>
            </div>
          </>
        )}
      </div>
      {!rows.length ? (
        <div className="rounded-xl bg-canvas px-6 py-8 text-center">
          <Icon name="folder" size={24} className="mx-auto mb-2 text-link" />
          <h3 className="mb-1 text-lead font-semibold">{t("organize_none")}</h3>
          <p className="text-muted">{t("organize_empty")}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {ordered.slice(0, limit).map((row) => {
            const folder = folders.get(row.id)!;
            const existing = snapshot.contexts.get(row.id);
            return (
              <li key={row.id} className="overflow-hidden rounded-xl border border-line bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 border-b border-line bg-canvas px-3 py-3 sm:px-4">
                  <h3 className="flex min-w-0 items-center gap-2 font-semibold">
                    <Icon name="folder" className="shrink-0 text-link" />
                    <bdi className="min-w-0 break-words">{folder.path}</bdi>
                  </h3>
                  <span
                    title={
                      row.personal
                        ? t("topics_matched")
                        : row.subject
                          ? t("organize_source")
                          : undefined
                    }
                    className="min-w-0 break-words text-caption text-muted"
                  >
                    {!row.name && !row.parentId && (
                      <span className="me-2 inline-block rounded-md border border-line bg-surface px-2 py-0.5 font-medium text-ink">
                        {t("organize_local_only")}
                      </span>
                    )}
                    {row.personal && <>{t("topics_title")} · </>}
                    {row.branch && <>{t("organize_branch")} · </>}
                    {row.subject ? (
                      <>
                        <bdi>{row.subject}</bdi> · {t("organize_matches")}{" "}
                        {formatNumber(row.support!)} / {formatNumber(row.pages)}
                      </>
                    ) : (
                      t("organize_cleanup")
                    )}
                  </span>
                </div>
                <div className="divide-y divide-line" role="group" aria-label={folder.path}>
                  {fields.map((field) => {
                    const value = row[field];
                    if (value === undefined) return null;
                    const key = selectionKey(row.id, field);
                    const locked =
                      field === "name" &&
                      row.requiresMove &&
                      skipped.has(selectionKey(row.id, "parentId"));
                    const before =
                      field === "name"
                        ? folder.name
                        : field === "parentId"
                          ? folders.get(folder.parentId)?.path
                          : existing;
                    const after =
                      field === "parentId"
                        ? (afterPaths.get(value) ?? folders.get(value)!.path)
                        : value;
                    return (
                      <label
                        key={key}
                        className={
                          "flex items-start gap-2.5 px-3 py-3 focus-within:bg-control sm:gap-3 sm:px-4 " +
                          (locked || busy ? "cursor-not-allowed" : "cursor-pointer hover:bg-canvas")
                        }
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 shrink-0 accent-link"
                          checked={!skipped.has(key)}
                          disabled={busy || !!locked}
                          onChange={() => toggle(row, key)}
                        />
                        <span className="grid min-w-0 flex-1 items-baseline gap-x-3 gap-y-1 sm:grid-cols-[minmax(7rem,23%)_minmax(0,1fr)]">
                          <span className="break-words font-medium">
                            {labels[field]}
                            {locked && (
                              <span className="mt-1 block text-caption font-normal text-muted">
                                {t("organize_requires_move")}
                              </span>
                            )}
                          </span>
                          <span
                            className={
                              "grid min-w-0 items-center gap-x-2 gap-y-1 " +
                              (before
                                ? "grid-cols-[minmax(0,1fr)_auto_minmax(0,1.25fr)] sm:gap-x-4"
                                : "")
                            }
                          >
                            {before && (
                              <>
                                <span className="sr-only">{t("organize_before")}</span>
                                <bdi className="min-w-0 break-words text-muted">{before}</bdi>
                                <Icon
                                  name="chevron-right"
                                  size={14}
                                  className="shrink-0 text-muted"
                                />
                              </>
                            )}
                            <span className="sr-only">{t("organize_after")}</span>
                            <bdi
                              className={
                                skipped.has(key)
                                  ? "min-w-0 break-words text-muted"
                                  : "min-w-0 break-words font-medium text-segment-on-ink"
                              }
                            >
                              {after}
                            </bdi>
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {limit < rows.length && (
        <Button className="mt-3" onClick={() => setLimit(limit + 40)}>
          {t("bookmarks_local_more")} · {formatNumber(rows.length - limit)}
        </Button>
      )}
      {!!paths.length && (
        <details className="group mt-3 text-caption text-muted">
          <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1.5 rounded-md font-medium text-link hover:underline">
            <Icon
              name="chevron-right"
              size={14}
              className="group-open:rotate-90 rtl:group-open:-rotate-90"
            />
            {t("organize_paths")} · {formatNumber(paths.length)}
          </summary>
          <ul className="mt-2 divide-y divide-line rounded-lg bg-canvas px-3 sm:px-4">
            {paths.map(({ id, before, after }) => (
              <li
                key={id}
                className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 break-words py-3 sm:gap-4"
              >
                <bdi className="min-w-0">{before}</bdi>
                <Icon name="chevron-right" size={14} />
                <bdi className="min-w-0 font-medium text-ink">{after}</bdi>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
