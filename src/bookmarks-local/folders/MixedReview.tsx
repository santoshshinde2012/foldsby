import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { formatNumber, t } from "../../i18n";
import type { ManagerFolder } from "../../lib/bookmarks/manager";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import type { MixedGroup } from "./mixed-groups";

interface Props {
  groups: readonly MixedGroup[];
  folders: ReadonlyMap<string, ManagerFolder>;
  bookmarks: readonly ManagerBookmark[];
  busy: boolean;
  error: string;
  apply: (groups: readonly MixedGroup[]) => void;
}

const pageSize = 50;

export function MixedReview({ groups, folders, bookmarks, busy, error, apply }: Props) {
  // Bind approval to this scan's exact proposals, never to a reusable name or ID.
  const [selected, setSelected] = useState<ReadonlySet<MixedGroup>>(() => new Set());
  const [limits, setLimits] = useState<ReadonlyMap<MixedGroup, number>>(() => new Map());
  const [review, setReview] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const previous = useRef(review);
  useEffect(() => {
    if (previous.current !== review) panel.current?.focus();
    previous.current = review;
  }, [review]);
  const pages = useMemo(() => new Map(bookmarks.map((page) => [page.id, page])), [bookmarks]);
  const chosen = groups.filter((group) => selected.has(group));
  const count = chosen.reduce((sum, group) => sum + group.members.length, 0);
  const ready = !busy && count > 0 && chosen.length === selected.size;
  return (
    <>
      <div
        ref={panel}
        key={review ? "review" : "choose"}
        role="group"
        tabIndex={-1}
        aria-label={t(review ? "folders_preview" : "native_choose")}
        className="min-h-28 flex-auto overflow-y-auto pb-4 outline-none"
      >
        <h3 className="mb-1 text-lead font-semibold">
          {t(review ? "folders_preview" : "native_choose")}
        </h3>
        <p className="mb-4 text-caption leading-relaxed text-muted">
          {t(review ? "mixed_notice" : "mixed_intro")}
        </p>
        <div className="space-y-3">
          {(review ? chosen : groups).map((group) => {
            const before = folders.get(group.parentId)!.path;
            const after = before + " / " + group.name;
            const limit = limits.get(group) ?? pageSize;
            const visible = group.members.slice(0, limit);
            const complete = visible.length === group.members.length;
            const checked = selected.has(group);
            return (
              <section
                key={group.members[0]}
                aria-label={after}
                className={
                  "overflow-hidden rounded-xl border bg-surface " +
                  (checked && !review ? "border-link/60" : "border-line")
                }
              >
                <label
                  className={
                    "flex flex-wrap items-center gap-2 px-3 py-3 sm:px-4 " +
                    (review
                      ? "bg-canvas"
                      : checked
                        ? "cursor-pointer bg-segment-on"
                        : "cursor-pointer bg-canvas hover:bg-control")
                  }
                >
                  {!review && (
                    <input
                      className="h-4 w-4 shrink-0 accent-link"
                      type="checkbox"
                      aria-label={[
                        t("cleanup_select"),
                        after,
                        formatNumber(group.members.length),
                      ].join(" · ")}
                      disabled={busy || !complete}
                      checked={checked}
                      onChange={() => {
                        const next = new Set(selected);
                        if (checked) next.delete(group);
                        else next.add(group);
                        setSelected(next);
                      }}
                    />
                  )}
                  <Icon name="folder" className="shrink-0 text-link" />
                  <bdi className="min-w-0 break-words font-semibold">{group.name}</bdi>
                  <span className="ms-auto flex items-center gap-1 text-caption tabular-nums text-muted">
                    <Icon name="bookmark" size={14} />
                    {!complete && <>{formatNumber(visible.length)} / </>}
                    {formatNumber(group.members.length)}
                  </span>
                </label>
                <dl className="grid gap-2 border-b border-line px-3 py-3 text-caption sm:grid-cols-2 sm:gap-4 sm:px-4">
                  <div className="min-w-0 break-words">
                    <dt className="mb-0.5 text-label text-muted">{t("organize_before")}</dt>
                    <dd>
                      <bdi>{before}</bdi>
                    </dd>
                  </div>
                  <div className="min-w-0 break-words">
                    <dt className="mb-0.5 text-label text-muted">{t("organize_after")}</dt>
                    <dd>
                      <bdi className="font-medium text-link">{after}</bdi>
                    </dd>
                  </div>
                </dl>
                <ul className="divide-y divide-line px-3 sm:px-4">
                  {visible.map((id) => {
                    const page = pages.get(id)!;
                    return (
                      <li key={id} className="flex items-start gap-2 py-2">
                        <Icon name="bookmark" size={14} className="mt-1 shrink-0 text-muted" />
                        <div className="min-w-0 break-words">
                          <bdi>{page.title.trim() ? page.title : t("common_untitled_folder")}</bdi>
                          {page.host && (
                            <div className="text-caption text-muted">
                              <bdi>{page.host}</bdi>
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {!complete && (
                  <div className="flex justify-center border-t border-line p-2">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => setLimits(new Map(limits).set(group, limit + pageSize))}
                    >
                      {t("cleanup_more")} · {formatNumber(group.members.length - visible.length)}
                    </Button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
      {error && (
        <p role="alert" className="pb-3 text-danger-ink">
          {error}
        </p>
      )}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line py-3 [&_button]:!h-auto [&_button]:min-h-10 [&_button]:max-w-full [&_button]:!whitespace-normal [&_button]:py-2">
        <p
          role="status"
          className="me-auto flex flex-wrap gap-x-3 text-caption tabular-nums text-muted"
        >
          <span>
            {t("native_new_folders")} · {formatNumber(chosen.length)}
          </span>
          <span>
            {t("cleanup_bookmarks_affected")} · {formatNumber(count)}
          </span>
        </p>
        {review ? (
          <>
            <Button disabled={busy} onClick={() => setReview(false)}>
              {t("native_back")}
            </Button>
            <Button
              key="move"
              variant="primary"
              disabled={!ready}
              onClick={() => {
                if (!ready) return;
                setReview(false);
                setSelected(new Set());
                apply(chosen);
              }}
            >
              {t("bookmarks_bulk_move")}
            </Button>
          </>
        ) : (
          <Button
            key="preview"
            variant="primary"
            disabled={!ready}
            onClick={() => setReview(true)}
            trailingIcon={<Icon name="chevron-right" size={14} />}
          >
            {t("folders_preview")} · {formatNumber(count)}
          </Button>
        )}
      </div>
    </>
  );
}
