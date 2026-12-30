import { useMemo, useState } from "react";
import { ALIGN_WITH_ROW, FOCUS } from "../../bookmarks/components";
import { Icon } from "../../components/icons";
import { formatNumber, t, uiLanguage } from "../../i18n";
import { MAX_CONTEXT_CHARS } from "../../lib/bookmarks/folder-limits";
import { bookmarksInScope } from "../../lib/bookmarks/scope";
import { BOOKMARK_LIMITS } from "../../shared";
import type { LibraryData } from "../library-data";
import { TopicPicker } from "../TopicPicker";
import { suggestedSearches } from "../suggestions";
import { type Draft, original, normalizeName } from "./drafts";
import { editable } from "./refactor";

const field =
  "block w-full min-w-0 rounded-lg border border-line-strong bg-surface px-3 py-2 text-body font-normal text-ink placeholder:text-faint focus:border-accent " +
  FOCUS;

export function FolderEditor({
  data,
  drafts,
  update,
  initial,
}: {
  data: LibraryData;
  drafts: ReadonlyMap<string, Draft>;
  update: (rows: Draft[]) => void;
  initial: string | null;
}) {
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState(initial);
  const [limit, setLimit] = useState(60);
  const available = useMemo(() => data.folders.filter(editable), [data]);
  const matches = useMemo(() => {
    const q = filter.trim().toLocaleLowerCase();
    return !q
      ? available
      : available.filter((f) =>
          [f.path, data.contexts.get(f.id)].some((s) => s?.toLocaleLowerCase().includes(q)),
        );
  }, [available, filter, data]);
  const selectedFolder = matches.find((f) => f.id === selected) ?? matches[0];
  const id = selectedFolder?.id;
  const picks = useMemo(
    () => (id ? suggestedSearches(bookmarksInScope(data, id)).slice(0, 3) : []),
    [data, id],
  );
  const blocked = useMemo(() => {
    const excluded = new Set([id]);
    for (const folder of data.folders) if (excluded.has(folder.parentId)) excluded.add(folder.id);
    return excluded;
  }, [data, id]);
  if (!available.length)
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <Icon name="folder" size={28} className="text-accent-text" />
        <p className="max-w-sm text-body leading-relaxed text-muted">{t("folders_empty")}</p>
      </div>
    );
  const current = (folder: (typeof available)[number]) =>
    drafts.get(folder.id) ?? original(folder, data.contexts);
  const draft = selectedFolder ? current(selectedFolder) : undefined;
  return (
    <div className="grid min-h-0 grid-cols-1 overflow-y-auto overscroll-contain md:grid-cols-[32%_minmax(0,1fr)]">
      <section className="flex min-w-0 flex-col gap-2 border-b border-line bg-canvas/70 p-4 md:border-b-0 md:border-e md:py-5">
        <label className="relative block">
          <span className="sr-only">{t("folders_filter")}</span>
          <Icon
            name="search"
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            placeholder={t("folders_filter")}
            className={field + " !ps-9 !text-caption"}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setLimit(60);
            }}
          />
        </label>
        <div className="-mx-1 max-h-32 grow space-y-0.5 overflow-y-auto p-1 md:h-72 md:max-h-72">
          {matches.slice(0, limit).map((f) => {
            const value = current(f);
            const parent = f.path.slice(0, -f.name.length).replace(/ \/ $/, "");
            const dirty =
              value.name !== (f.untitled ? "" : f.name) ||
              value.parentId !== f.parentId ||
              value.context !== (data.contexts.get(f.id) ?? "");
            return (
              <button
                key={f.id}
                aria-pressed={f.id === id}
                title={f.path}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-body ${FOCUS} ${f.id === id ? "bg-segment-on text-segment-on-ink" : "hover:bg-control"}`}
                onClick={() => setSelected(f.id)}
              >
                <Icon name="folder" className={f.id === id ? "shrink-0" : "shrink-0 text-muted"} />
                <span className="min-w-0 flex-1">
                  <span dir="auto" className={`block truncate font-medium ${ALIGN_WITH_ROW}`}>
                    {f.name}
                  </span>
                  <span
                    dir="auto"
                    className={`block truncate text-micro ${ALIGN_WITH_ROW} ${f.id === id ? "text-segment-on-ink" : "text-muted"}`}
                  >
                    {parent}
                  </span>
                </span>
                {dirty ? (
                  <Icon name="rewrite" className="shrink-0 text-link" />
                ) : (
                  <span className={`text-micro tabular-nums ${f.id === id ? "" : "text-muted"}`}>
                    {formatNumber(f.totalCount)}
                  </span>
                )}
              </button>
            );
          })}
          {matches.length > limit && (
            <button
              className={"p-2 text-caption text-link " + FOCUS}
              onClick={() => setLimit((n) => n + 60)}
            >
              {t("bookmarks_local_more")}
            </button>
          )}
        </div>
        <div className="space-y-1.5 border-t border-line pt-3">
          <select
            aria-label={t("folders_style")}
            disabled={!matches.length}
            aria-describedby="bulk-rename-help"
            className={field + " !text-caption !font-medium"}
            value=""
            onChange={(event) => {
              const style = event.target.value;
              if (style !== "spaces" && style !== "case" && style !== "lower") return;
              update(
                matches.map((folder) => {
                  const row = current(folder);
                  return { ...row, name: normalizeName(row.name, style, uiLanguage()) };
                }),
              );
            }}
          >
            <option value="" disabled>
              {t("folders_style")} · {formatNumber(matches.length)}
            </option>
            <option value="spaces">{t("folders_spaces")}</option>
            <option value="case">{t("folders_case")}</option>
            <option value="lower">{t("folders_lower")}</option>
          </select>
          <p id="bulk-rename-help" className="text-micro leading-normal text-muted">
            {t("folders_bulk_help")}
          </p>
        </div>
      </section>
      {!matches.length && (
        <p
          role="status"
          className="flex flex-col items-center justify-center gap-3 px-4 py-8 text-center text-body text-muted"
        >
          <Icon name="search" size={24} className="text-faint" />
          {t("folders_none")}
        </p>
      )}
      {draft && selectedFolder && (
        <section className="min-w-0 space-y-4 p-4 text-body font-medium sm:p-6">
          <p className="text-caption font-normal leading-relaxed text-muted">
            {t("folders_intro")}
          </p>
          <label className="block space-y-1.5">
            <span>{t("folders_name")}</span>
            <input
              className={field}
              dir="auto"
              value={draft.name}
              maxLength={BOOKMARK_LIMITS.MAX_FOLDER_NAME_CHARS}
              onChange={(e) => update([{ ...draft, name: e.target.value }])}
            />
          </label>
          <label className="block space-y-1.5">
            <span>{t("folders_parent")}</span>
            <select
              value={draft.parentId}
              className={field}
              onChange={(e) => update([{ ...draft, parentId: e.target.value }])}
            >
              {data.folders
                .filter(
                  (f) =>
                    !blocked.has(f.id) && !f.unmodifiable && f.syncing === selectedFolder.syncing,
                )
                .map((f) => (
                  <option key={f.id} value={f.id} dir="auto">
                    {f.path}
                  </option>
                ))}
            </select>
          </label>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <label htmlFor="context">{t("folders_context")}</label>
              <span className="shrink-0 text-micro font-normal tabular-nums text-muted">
                {formatNumber(draft.context.length)} / {formatNumber(MAX_CONTEXT_CHARS)}
              </span>
            </div>
            <textarea
              id="context"
              aria-describedby="context-help"
              rows={3}
              dir="auto"
              className={field}
              value={draft.context}
              maxLength={MAX_CONTEXT_CHARS}
              placeholder={t("folders_example")}
              onChange={(e) => update([{ ...draft, context: e.target.value }])}
            />
            <p id="context-help" className="text-caption font-normal leading-relaxed text-muted">
              {t("folders_help")}
            </p>
            <TopicPicker
              topics={data.topics}
              value={draft.context}
              folder
              onChange={(context) => update([{ ...draft, context }])}
            />
            <div className="flex flex-wrap gap-2 pt-1 empty:hidden">
              {picks.map((word) => {
                const next = [draft.context.trim(), word].filter(Boolean).join(", ");
                return (
                  next.length <= MAX_CONTEXT_CHARS &&
                  !draft.context.toLocaleLowerCase().includes(word.toLocaleLowerCase()) && (
                    <button
                      key={word}
                      onClick={() => update([{ ...draft, context: next }])}
                      className={
                        "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 py-1 text-caption font-medium text-accent-text hover:underline " +
                        FOCUS
                      }
                    >
                      <Icon name="plus" size={14} className="shrink-0" />
                      <bdi className="min-w-0 break-words">{word}</bdi>
                    </button>
                  )
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
