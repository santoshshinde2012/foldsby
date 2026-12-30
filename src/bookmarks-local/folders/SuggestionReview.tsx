import { useMemo, useState } from "react";
import { Icon } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { formatNumber, t } from "../../i18n";
import type { LibraryData } from "../library-data";
import { fields, selectionKey, type Recommendation } from "./analysis";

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
  const [limit, setLimit] = useState(40);
  const selected = keys.length - skipped.size;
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
    <div className="min-h-0 overflow-y-auto px-5 pb-5 text-body md:px-7">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 py-3 text-caption text-muted">
        <span>
          {t("organize_analyzed")}{" "}
          <strong className="ms-1 text-ink">{formatNumber(snapshot.bookmarks.length)}</strong>
        </span>
        {!!keys.length && (
          <>
            <span role="status">
              {t("organize_selected")}{" "}
              <strong className="ms-1 text-link">
                {formatNumber(selected)} / {formatNumber(keys.length)}
              </strong>
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="ms-auto"
              disabled={busy}
              onClick={() => change(new Set(selected ? keys : []))}
            >
              {t(selected ? "organize_clear" : "organize_all")}
            </Button>
          </>
        )}
      </div>
      {!rows.length ? (
        <div className="rounded-xl border border-line bg-surface px-6 py-8 text-center">
          <h3 className="mb-1 text-lead font-semibold">{t("organize_none")}</h3>
          <p className="text-muted">{t("organize_empty")}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.slice(0, limit).map((row) => {
            const folder = folders.get(row.id)!;
            const existing = snapshot.contexts.get(row.id);
            return (
              <li key={row.id} className="overflow-hidden rounded-xl border border-line bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 border-b border-line px-4 py-3">
                  <h3 className="flex min-w-0 items-center gap-2 font-semibold">
                    <Icon name="folder" className="shrink-0 text-link" />
                    <bdi className="break-words">{folder.path}</bdi>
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
                <div className="py-1.5" role="group" aria-label={folder.path}>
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
                    const after = field === "parentId" ? folders.get(value)!.path : value;
                    return (
                      <label
                        key={key}
                        className="flex cursor-pointer items-start gap-3 px-4 py-2 hover:bg-control focus-within:bg-control"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 shrink-0 accent-link"
                          checked={!skipped.has(key)}
                          disabled={busy || !!locked}
                          onChange={() => toggle(row, key)}
                        />
                        <span className="grid min-w-0 flex-1 items-baseline gap-x-3 gap-y-0.5 sm:grid-cols-[minmax(7rem,24%)_1fr]">
                          <span className="break-words text-muted">
                            {labels[field]}
                            {locked && (
                              <span className="block text-caption">
                                {t("organize_requires_move")}
                              </span>
                            )}
                          </span>
                          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                            {before && (
                              <>
                                <span className="sr-only">{t("organize_before")}</span>
                                <bdi className="break-words text-muted">{before}</bdi>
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
                                skipped.has(key) && row.pages !== 1 && !row.personal
                                  ? "break-words text-muted line-through"
                                  : "break-words font-medium text-ink"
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
        <details className="mt-4 text-caption text-muted">
          <summary className="cursor-pointer font-medium text-link">
            {t("organize_paths")} · {formatNumber(paths.length)}
          </summary>
          <ul className="mt-2 divide-y divide-line">
            {paths.map(({ id, before, after }) => (
              <li key={id} className="flex flex-wrap items-center gap-2 break-words py-1.5">
                <bdi>{before}</bdi>
                <Icon name="chevron-right" size={14} />
                <bdi className="font-medium text-ink">{after}</bdi>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
