import { useMemo, useState } from "react";
import { FOCUS } from "../../bookmarks/components";
import { Icon } from "../../components/icons";
import { t, uiLanguage } from "../../i18n";
import { MAX_CONTEXT_CHARS } from "../../lib/bookmarks/folder-limits";
import { bookmarksInScope } from "../../lib/bookmarks/scope";
import { BOOKMARK_LIMITS } from "../../shared";
import type { LibraryData } from "../library-data";
import { TopicPicker } from "../TopicPicker";
import { suggestedSearches } from "../suggestions";
import { type Draft, original, normalizeName } from "./drafts";
import { editable } from "./refactor";

const field =
  "w-full rounded-xl border border-line-strong bg-canvas px-3 py-2.5 text-body font-normal text-ink " +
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
  if (!available.length) return <p className="p-6 text-lead text-muted">{t("folders_empty")}</p>;
  const current = (folder: (typeof available)[number]) =>
    drafts.get(folder.id) ?? original(folder, data.contexts);
  const draft = selectedFolder ? current(selectedFolder) : undefined;
  return (
    <div className="grid min-h-0 gap-6 overflow-y-auto px-5 py-5 md:grid-cols-3 md:px-7">
      <section className="min-w-0 space-y-3">
        <label className="relative block">
          <span className="sr-only">{t("folders_filter")}</span>
          <input
            type="search"
            placeholder={t("folders_filter")}
            className={field}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setLimit(60);
            }}
          />
        </label>
        <div className="max-h-40 space-y-1 overflow-y-auto p-1 md:max-h-72">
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
                className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-body ${FOCUS} ${f.id === id ? "bg-segment-on text-segment-on-ink" : "hover:bg-control"}`}
                onClick={() => setSelected(f.id)}
              >
                <Icon name="folder" className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block truncate font-medium">
                    {f.name}
                  </span>
                  <span dir="auto" className="block truncate text-micro opacity-80">
                    {parent}
                  </span>
                </span>
                {dirty ? (
                  <Icon name="rewrite" className="shrink-0 text-link" />
                ) : (
                  <span className="text-caption">{f.totalCount}</span>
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
          {!matches.length && (
            <p role="status" className="p-3 text-body text-muted">
              {t("folders_none")}
            </p>
          )}
        </div>
        <div className="space-y-2 border-t border-line pt-3">
          <select
            aria-label={t("folders_style")}
            disabled={!matches.length}
            className={field}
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
              {t("folders_style")} · {matches.length}
            </option>
            <option value="spaces">{t("folders_spaces")}</option>
            <option value="case">{t("folders_case")}</option>
            <option value="lower">{t("folders_lower")}</option>
          </select>
          <p className="text-caption text-muted">{t("folders_bulk_help")}</p>
        </div>
      </section>
      {draft && selectedFolder && (
        <section className="min-w-0 space-y-5 text-body font-medium md:col-span-2 md:border-s md:border-line md:ps-6">
          <label className="block space-y-2">
            <span>{t("folders_name")}</span>
            <input
              className={field}
              dir="auto"
              value={draft.name}
              maxLength={BOOKMARK_LIMITS.MAX_FOLDER_NAME_CHARS}
              onChange={(e) => update([{ ...draft, name: e.target.value }])}
            />
          </label>
          <label className="block space-y-2">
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
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="context">{t("folders_context")}</label>
              <span className="text-caption font-normal text-muted">
                {draft.context.length} / {MAX_CONTEXT_CHARS}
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
            <div className="flex flex-wrap gap-2 pt-1">
              {picks.map((word) => {
                const next = [draft.context.trim(), word].filter(Boolean).join(", ");
                return (
                  next.length <= MAX_CONTEXT_CHARS &&
                  !draft.context.toLocaleLowerCase().includes(word.toLocaleLowerCase()) && (
                    <button
                      key={word}
                      onClick={() => update([{ ...draft, context: next }])}
                      className={
                        "inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1.5 text-caption font-medium hover:text-link " +
                        FOCUS
                      }
                    >
                      <Icon name="plus" />
                      {word}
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
