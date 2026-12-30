import { useEffect, useMemo, useRef, useState } from "react";
import { FOCUS } from "../../bookmarks/components";
import { Icon } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { formatNumber, t } from "../../i18n";
import type { ManagerFolder } from "../../lib/bookmarks/manager";
import type { NativeCollection } from "./native-collections";

import type { CollectionAnalysis } from "./collection-analysis";
import { NativeAnalysis, NativeSteps } from "./NativeAnalysis";

export { NativeSteps };

interface Props {
  analysis: CollectionAnalysis;
  collections: readonly NativeCollection[];
  folders: ReadonlyMap<string, ManagerFolder>;
  busy: boolean;
  error: string;
  apply: (chosen: readonly NativeCollection[]) => void;
}

const pageSize = 50;

function Impact({
  folders,
  created,
  moved,
  crossings,
}: {
  folders: number;
  created: number;
  moved: number;
  crossings: number;
}) {
  const metrics = [
    [t("native_new_folders"), created],
    [t("native_moving"), moved],
    [t("native_crossings"), crossings],
  ] as const;
  const cell =
    "flex min-w-0 flex-col gap-1 break-words px-3 even:border-s sm:[&:not(:first-child)]:border-s";
  return (
    <div role="status" className="mb-4 rounded-xl bg-canvas py-3 text-caption text-muted">
      <dl className="grid grid-cols-2 gap-y-3 sm:grid-cols-4">
        <div className={cell}>
          <dt>{t("bookmarks_folders_nav_label")}</dt>
          <dd className="order-first flex flex-wrap items-center gap-1 text-heading font-semibold tabular-nums text-ink">
            <span className="sr-only">{t("organize_before")}</span>
            <span>{formatNumber(folders)}</span>
            {created > 0 && (
              <>
                <Icon name="chevron-right" size={14} className="text-faint" />
                <span className="sr-only">{t("organize_after")}</span>
                <span className="text-link">{formatNumber(folders + created)}</span>
              </>
            )}
          </dd>
        </div>
        {metrics.map(([label, n]) => (
          <div key={label} className={cell}>
            <dt>{label}</dt>
            <dd className="order-first text-heading font-semibold tabular-nums text-ink">
              {formatNumber(n)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function NativeCollections({ analysis, collections, folders, busy, error, apply }: Props) {
  const [filter, setFilter] = useState("");
  const [limits, setLimits] = useState<ReadonlyMap<NativeCollection, number>>(() => new Map());
  // Scope both approval steps to the exact objects from this scan. The same
  // collection name can be proposed independently in two sync scopes.
  const [selected, setSelected] = useState<ReadonlySet<NativeCollection>>(() => new Set());
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const review = step === 3;
  const panel = useRef<HTMLDivElement>(null);
  const previous = useRef(step);
  useEffect(() => {
    if (previous.current !== step) panel.current?.focus();
    previous.current = step;
  }, [step]);
  const indexed = useMemo(
    () =>
      collections.map((group) => {
        const path = folders.get(group.parentId)!.path + " / " + group.name;
        const members = group.members.map(({ id, topic }) => {
          const folder = folders.get(id)!;
          const after = path + " / " + folder.name;
          return {
            id,
            topic,
            before: folder.path,
            after,
            text: [folder.path, after, topic].join(" ").toLocaleLowerCase(),
          };
        });
        const evidence = analysis.evidence.get(group.members[0]!.id);
        return { group, path, members, evidence };
      }),
    [analysis, collections, folders],
  );
  const query = filter.trim().toLocaleLowerCase();
  // Even a match on a single path shows the entire group. No partial
  // group may enter review, including one with members below the page limit.
  const shown = indexed.flatMap(({ group, path, members, evidence }) => {
    const limit = limits.get(group) ?? pageSize;
    if (query && !members.some(({ text }) => text.includes(query))) return [];
    return [
      {
        group,
        path,
        evidence,
        visible: members.slice(0, limit),
        complete: !!evidence && members.length <= limit,
      },
    ];
  });
  const chosen = shown.filter(({ group, complete }) => complete && selected.has(group));
  const count = chosen.reduce((sum, { group }) => sum + group.members.length, 0);
  const ready = !busy && count > 0 && chosen.length === selected.size;
  const crossings = chosen.reduce((n, item) => n + (item.evidence?.crossings ?? 0), 0);
  function reset() {
    setStep(1);
    setSelected(new Set());
    setLimits(new Map());
    setFilter("");
  }
  return (
    <>
      <NativeSteps step={step} />
      <div
        key={step}
        ref={panel}
        tabIndex={-1}
        role="group"
        aria-label={t(step === 1 ? "native_analysis" : review ? "native_review" : "native_choose")}
        className="min-h-28 flex-auto overflow-y-auto outline-none"
      >
        {step === 1 ? (
          <NativeAnalysis analysis={analysis} available={collections.length > 0} />
        ) : (
          <>
            <Impact
              folders={analysis.folders}
              created={chosen.length}
              moved={count}
              crossings={crossings}
            />
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 flex-1 basis-48 text-caption text-muted">
                {t(review ? "native_move_notice" : "native_evidence_hint")}
              </p>
              {!review && (
                <label className="relative min-w-0 max-w-full max-sm:w-full">
                  <Icon
                    name="search"
                    size={15}
                    className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-faint"
                  />
                  <input
                    type="search"
                    aria-label={t("folders_filter")}
                    placeholder={t("folders_filter")}
                    className={
                      "h-9 w-full rounded-lg border border-line-strong bg-surface pe-3 ps-9 text-caption sm:w-48 " +
                      FOCUS
                    }
                    disabled={busy}
                    value={filter}
                    onChange={(event) => {
                      setSelected(new Set());
                      setLimits(new Map());
                      setFilter(event.target.value);
                    }}
                  />
                </label>
              )}
            </div>
            <div className="pb-4" key={query}>
              {!shown.length && (
                <p role="status" className="py-6 text-center text-muted">
                  {t("folders_none")}
                </p>
              )}
              {(review ? chosen : shown).map(({ group, path, visible, complete, evidence }) => (
                <section
                  key={group.members[0]!.id}
                  aria-label={group.name}
                  className={
                    "mb-3 overflow-hidden rounded-xl border bg-surface last:mb-0 " +
                    (selected.has(group) && !review ? "border-link/60" : "border-line")
                  }
                >
                  <label
                    className={
                      "flex flex-wrap items-center gap-2 px-3 py-3 sm:px-4 " +
                      (review
                        ? "bg-canvas"
                        : selected.has(group)
                          ? "cursor-pointer bg-segment-on"
                          : "cursor-pointer bg-canvas hover:bg-control")
                    }
                  >
                    {!review && (
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 accent-link"
                        disabled={busy || !complete}
                        aria-label={[
                          t("cleanup_select"),
                          path,
                          t("bookmarks_folders_nav_label"),
                          formatNumber(group.members.length),
                        ].join(" · ")}
                        checked={complete && selected.has(group)}
                        onChange={() => {
                          const next = new Set(selected);
                          if (next.has(group)) next.delete(group);
                          else next.add(group);
                          setSelected(next);
                        }}
                      />
                    )}
                    <Icon name="folder" className="shrink-0 text-link" />
                    <bdi className="min-w-0 break-words font-semibold">{path}</bdi>
                    <span className="ms-auto text-caption text-muted">
                      {t("bookmarks_folders_nav_label")} ·{" "}
                      {!complete && <>{formatNumber(visible.length)} / </>}
                      {formatNumber(group.members.length)}
                    </span>
                  </label>
                  {evidence ? (
                    <dl className="flex flex-wrap gap-x-4 gap-y-1 border-b border-line px-3 py-2 text-caption sm:px-4">
                      {(
                        [
                          [t("native_sites"), evidence.sites],
                          [t("native_topics"), evidence.topics],
                          [t("native_crossings"), evidence.crossings],
                        ] as const
                      ).map(([label, n]) => (
                        <div key={label} className="flex min-w-0 items-center gap-1.5">
                          <dt className="break-words text-muted">{label}</dt>
                          <dd className="font-semibold tabular-nums">{formatNumber(n)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p role="alert" className="p-3 text-danger-ink">
                      {t("folders_stale")}
                    </p>
                  )}
                  {group.crossRoot && (
                    <p
                      role="alert"
                      className="flex items-start gap-2 bg-warn-soft px-3 py-2.5 text-caption font-medium text-warn-ink sm:px-4"
                    >
                      <Icon name="alert-triangle" className="mt-0.5 shrink-0" />
                      {t("native_collections_roots")}
                    </p>
                  )}
                  <ul className="divide-y divide-line">
                    {visible.map(({ id, topic, before, after }) => (
                      <li key={id} className="space-y-2 px-3 py-3 sm:px-4">
                        <bdi className="inline-block max-w-full break-words rounded-md bg-segment-on px-2 py-0.5 text-label font-medium text-segment-on-ink">
                          {topic}
                        </bdi>
                        <div className="grid gap-2 text-caption sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-3">
                          <div className="min-w-0 break-words">
                            <div className="mb-0.5 text-label text-muted">
                              {t("organize_before")}
                            </div>
                            <bdi className="text-muted">{before}</bdi>
                          </div>
                          <Icon
                            name="chevron-right"
                            className="hidden self-center text-faint sm:block"
                          />
                          <div className="min-w-0 break-words">
                            <div className="mb-0.5 text-label text-muted">
                              {t("organize_after")}
                            </div>
                            <bdi className="font-medium">{after}</bdi>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {!complete && evidence && (
                    <div className="flex justify-center border-t border-line p-2">
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          setLimits(new Map(limits).set(group, visible.length + pageSize))
                        }
                      >
                        {t("cleanup_more")} · {formatNumber(group.members.length - visible.length)}
                      </Button>
                    </div>
                  )}
                </section>
              ))}
            </div>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-danger-ink">
          {error}
        </p>
      )}
      {(step !== 1 || collections.length > 0) && (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line py-3 [&_button]:!h-auto [&_button]:min-h-10 [&_button]:max-w-full [&_button]:!whitespace-normal [&_button]:py-2">
          {step === 1 ? (
            <>
              <p className="me-auto flex items-center gap-2 text-body font-medium">
                <Icon name="folder" />
                {t("native_new_folders")}
                <span className="rounded-full bg-segment-on px-2 py-0.5 font-semibold text-segment-on-ink">
                  {formatNumber(collections.length)}
                </span>
              </p>
              <Button
                variant="primary"
                disabled={busy}
                trailingIcon={<Icon name="chevron-right" />}
                onClick={() => setStep(2)}
              >
                {t("native_next")}
              </Button>
            </>
          ) : (
            <>
              <Button
                className="me-auto"
                disabled={busy}
                leadingIcon={
                  <span className="rotate-180">
                    <Icon name="chevron-right" />
                  </span>
                }
                onClick={() => setStep(review ? 2 : 1)}
              >
                {t("native_back")}
              </Button>
              {review ? (
                <>
                  <Button key="cancel" variant="ghost" disabled={busy} onClick={reset}>
                    {t("bookmarks_backup_cancel")}
                  </Button>
                  <Button
                    key="move"
                    variant="primary"
                    disabled={!ready}
                    onClick={() => {
                      if (!ready) return;
                      reset();
                      apply(chosen.map(({ group }) => group));
                    }}
                  >
                    {t("bookmarks_bulk_move")}
                  </Button>
                </>
              ) : (
                <Button
                  key="preview"
                  trailingIcon={<Icon name="chevron-right" size={14} />}
                  variant="primary"
                  disabled={!ready}
                  onClick={() => setStep(3)}
                >
                  {t("folders_preview")} · {formatNumber(count)}
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
