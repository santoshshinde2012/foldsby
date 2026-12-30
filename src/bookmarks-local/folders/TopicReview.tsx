import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FOCUS } from "../../bookmarks/components";
import { Icon } from "../../components/icons";
import { Button, IconButton } from "../../components/ui/Button";
import { ConfirmActions } from "../../components/ui/confirm";
import { formatNumber, t, tp } from "../../i18n";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { topicKey, type Topic } from "../../lib/bookmarks/topic-catalog";
import { previewSelection, reviewRows, toggleTopic, type TopicPreview } from "./topic-review";

interface Props {
  preview: TopicPreview;
  busy: boolean;
  error: string;
  onBack: () => void;
  onSave: (catalog: readonly Topic[], first: Topic) => void;
}

export function TopicReview({ preview, busy, error, onBack, onSave }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  const [discard, setDiscard] = useState(false);
  const [plan, setPlan] = useState<ReturnType<typeof previewSelection>>();
  const rows = useMemo(() => reviewRows(preview), [preview]);
  const filter = topicKey(query);
  const visible = rows.filter((row) =>
    plan ? selected.has(row.topic.name) : row.terms.some((term) => term.includes(filter)),
  );
  const total = preview.bookmarks.length;

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!discard) (search.current ?? heading.current)?.focus();
  }, [plan, discard]);

  function back() {
    if (busy) return;
    if (discard) setDiscard(false);
    else if (plan) setPlan(undefined);
    else if (selected.size) setDiscard(true);
    else onBack();
  }
  function advance() {
    if (busy || discard || !selected.size) return;
    if (plan) onSave(plan.catalog, plan.additions[0]!);
    else setPlan(previewSelection(preview, selected));
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="topics-review-heading"
      onCancel={(e) => {
        e.preventDefault();
        back();
      }}
      className="m-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-float backdrop:bg-scrim/60"
    >
      <div className={`flex max-h-[90vh] flex-col ${!plan && rows.length > 5 ? "h-[44rem]" : ""}`}>
        <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3 md:px-6">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
            <Icon name="sparkles" size={19} />
          </span>
          <h2
            id="topics-review-heading"
            tabIndex={-1}
            ref={heading}
            className="min-w-0 flex-1 break-words text-title font-semibold outline-none"
          >
            {t(plan ? "folders_preview" : "topics_suggestions")}
          </h2>
          <IconButton
            type="button"
            size="sm"
            disabled={busy}
            aria-label={t("options_bookmarks_close_button")}
            onClick={back}
          >
            <Icon name="x" />
          </IconButton>
        </header>
        <div
          className="min-h-0 flex-auto scroll-pt-24 overflow-y-auto"
          key={plan ? "review" : "select"}
        >
          <div className="space-y-3 px-4 pt-4 md:px-6">
            {plan ? (
              <div className="space-y-2 rounded-xl bg-accent-soft p-4 text-body text-accent-text">
                <p className="font-semibold">
                  {t("topics_coverage", { matched: plan.covered, total })}
                </p>
                <progress
                  className="folder-score h-2 w-full text-link"
                  aria-label={t("organize_matches")}
                  value={plan.covered}
                  max={total || 1}
                />
                <p>{t("topics_save_help")}</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-caption text-muted">
                  <span>
                    {t("organize_analyzed")}{" "}
                    <strong className="ms-1 text-ink">{formatNumber(total)}</strong>
                  </span>
                  <span>
                    {t("native_topics")}{" "}
                    <strong className="ms-1 text-link">{formatNumber(rows.length)}</strong>
                  </span>
                </div>
                {rows.length > 0 && (
                  <p className="text-body leading-relaxed text-muted">{t("topics_suggest_help")}</p>
                )}
              </>
            )}
          </div>
          {!plan && !!rows.length && (
            <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-surface px-4 py-3 md:px-6">
              <label className="flex min-w-0 flex-1 basis-full sm:basis-52 items-center gap-2 rounded-xl border border-line-strong bg-canvas px-3 text-muted focus-within:border-link focus-within:ring-2 focus-within:ring-link/20">
                <Icon name="search" className="shrink-0" />
                <input
                  type="search"
                  ref={search}
                  value={query}
                  disabled={discard}
                  dir="auto"
                  spellCheck={false}
                  autoComplete="off"
                  aria-label={t("topics_filter")}
                  placeholder={t("topics_filter")}
                  className="h-10 min-w-0 flex-1 bg-transparent text-body text-ink focus-visible:!outline-none"
                  onChange={(e) => setQuery(e.target.value)}
                />
                <span aria-live="polite" className="text-caption tabular-nums">
                  <bdi dir="ltr">
                    {formatNumber(visible.length)} / {formatNumber(rows.length)}
                  </bdi>
                </span>
              </label>
              {!filter && (
                <Button
                  size="sm"
                  type="button"
                  variant="ghost"
                  disabled={discard}
                  onClick={() =>
                    setSelected(new Set(selected.size ? [] : rows.map((r) => r.topic.name)))
                  }
                >
                  {t(selected.size ? "organize_clear" : "organize_all")}
                </Button>
              )}
            </div>
          )}
          <div className={plan ? "px-4 py-4 md:px-6" : "px-4 pb-4 md:px-6"}>
            {visible.length ? (
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                {visible.map((row) => (
                  <TopicChoice
                    key={row.topic.name}
                    row={row}
                    bookmarks={plan?.matches.get(row.topic.name)}
                    count={plan ? (plan.matches.get(row.topic.name)?.length ?? 0) : row.count}
                    checked={selected.has(row.topic.name)}
                    confirmed={!!plan}
                    disabled={discard}
                    onToggle={() => setSelected((previous) => toggleTopic(rows, previous, row))}
                  />
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-line bg-canvas p-6 text-center text-body text-muted">
                {t(rows.length ? "topics_filter_empty" : "organize_none")}
              </p>
            )}
          </div>
        </div>
        <footer className="shrink-0 space-y-2 border-t border-line px-4 py-3 md:px-6">
          {plan && error && (
            <p role="alert" className="text-caption text-danger-ink">
              {error}
            </p>
          )}
          {discard && (
            <p role="alert" className="text-body font-medium">
              {t("folders_leave")}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ConfirmActions
              armed={discard}
              onCancel={() => setDiscard(false)}
              onConfirm={onBack}
              cancelLabel={t("bookmarks_backup_cancel")}
              confirmLabel={t("folders_discard")}
              className="flex-wrap"
            />
            {!discard && (
              <>
                <span
                  role="status"
                  className="me-auto text-caption font-medium tabular-nums text-link"
                >
                  {tp("bookmarks_bulk_selected", selected.size)}
                </span>
                <Button type="button" disabled={busy} onClick={back}>
                  {t("native_back")}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={busy || !selected.size}
                  onClick={advance}
                >
                  {busy
                    ? t("common_working")
                    : t(plan ? "bookmarks_local_save" : "folders_preview")}
                </Button>
              </>
            )}
          </div>
        </footer>
      </div>
    </dialog>
  );
}

function TopicChoice({
  row,
  count,
  bookmarks,
  checked,
  confirmed,
  disabled,
  onToggle,
}: {
  row: ReturnType<typeof reviewRows>[number];
  count: number;
  bookmarks: readonly ManagerBookmark[] | undefined;
  checked: boolean;
  confirmed: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const id = useId();
  const { topic, ancestors } = row;
  return (
    <li>
      <label
        className={`flex items-start gap-3 px-3 py-3 sm:px-4 ${confirmed ? "" : checked ? "cursor-pointer bg-accent-soft" : "cursor-pointer hover:bg-control"}`}
      >
        {confirmed ? (
          <Icon name="check" className="mt-1 shrink-0 text-link" />
        ) : (
          <input
            type="checkbox"
            checked={checked}
            disabled={disabled}
            aria-label={topic.name}
            aria-describedby={id}
            className={`mt-1 h-4 w-4 shrink-0 accent-link ${FOCUS}`}
            onChange={onToggle}
          />
        )}
        <span className="min-w-0 flex-1 space-y-1.5" id={id}>
          <span className="flex flex-wrap items-center justify-between gap-1">
            <bdi className="min-w-0 break-words text-body font-semibold">{topic.name}</bdi>
            {!bookmarks && (
              <span className="flex items-center gap-1.5 text-caption tabular-nums text-muted">
                <span className="hidden sm:inline">{t("organize_matches")}</span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-control px-2 py-0.5 font-medium text-ink">
                  <Icon name="bookmark" size={13} />
                  <span className="sr-only sm:hidden">{t("organize_matches")}</span>
                  {formatNumber(count)}
                </span>
              </span>
            )}
          </span>
          {!!ancestors.length && (
            <bdi className="block break-words text-caption text-muted">{ancestors.join(" › ")}</bdi>
          )}
          {!!topic.aliases.length && (
            <span className="flex flex-wrap gap-1">
              {topic.aliases.map((alias) => (
                <bdi
                  key={alias}
                  className="max-w-full break-words rounded-md border border-line bg-surface px-2 py-0.5 text-caption text-muted"
                >
                  {alias}
                </bdi>
              ))}
            </span>
          )}
        </span>
      </label>
      {bookmarks && <TopicMatches name={topic.name} bookmarks={bookmarks} />}
    </li>
  );
}

function TopicMatches({
  name,
  bookmarks,
}: {
  name: string;
  bookmarks: readonly ManagerBookmark[];
}) {
  const [limit, setLimit] = useState(0);
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (limit === 12) details.current?.scrollIntoView({ block: "nearest" });
  }, [limit]);
  return (
    <details
      ref={details}
      className="ms-10 me-3 mb-3 text-caption sm:ms-11 sm:me-4"
      onToggle={(event) => setLimit(event.currentTarget.open ? 12 : 0)}
    >
      <summary className="cursor-pointer rounded-md font-medium text-link">
        {t("organize_matches")} · {formatNumber(bookmarks.length)}
        <span className="sr-only"> · {name}</span>
      </summary>
      {limit > 0 && (
        <div className="mt-2 max-h-52 overflow-auto rounded-xl border border-line bg-canvas px-3">
          <ul className="divide-y divide-line">
            {bookmarks.slice(0, limit).map((bookmark) => (
              <li key={bookmark.id} className="min-w-0 py-2">
                <bdi className="block break-words font-medium">
                  {bookmark.title || bookmark.host || "—"}
                </bdi>
                <bdi className="block break-words text-muted">{bookmark.folderPath}</bdi>
              </li>
            ))}
          </ul>
          {bookmarks.length > limit && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setLimit((previous) => previous + 24)}
            >
              {t("bookmarks_local_more")}
            </Button>
          )}
        </div>
      )}
    </details>
  );
}
