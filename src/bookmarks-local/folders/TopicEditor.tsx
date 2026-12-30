import { useEffect, useMemo, useRef, useState } from "react";
import { FOCUS } from "../../bookmarks/components";
import { Icon } from "../../components/icons";
import { Button, IconButton } from "../../components/ui/Button";
import { ConfirmActions } from "../../components/ui/confirm";
import { formatNumber, t } from "../../i18n";
import { TOPIC_MAX_CHARS, TOPIC_MAX_COUNT, type Topic } from "../../lib/bookmarks/topic-catalog";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { saveTopics, TopicConflictError } from "../../lib/bookmarks/topic-store";
import { suggestTopics } from "../auto-topics";
import { TopicReview } from "./TopicReview";
import type { TopicPreview } from "./topic-review";
import { canKeepName, draftFor, planTopic, removeTopic, topicRows } from "./topic-drafts";

const field =
  "w-full rounded-xl border border-line-strong bg-canvas px-3 py-2.5 text-body font-normal text-ink " +
  FOCUS;

type Destination = Topic | "new" | "close";
type Confirmation = { remove: Topic } | { discard: Destination };

export function TopicEditor({
  bookmarks,
  topics,
  onClose,
  onChange,
}: {
  bookmarks: readonly ManagerBookmark[];
  topics: readonly Topic[];
  onClose: () => void;
  onChange: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const active = useRef<HTMLButtonElement>(null);
  // Hold the exact reviewed snapshot across library refreshes. The store
  // checks it against the latest catalog under its write lock.
  const [catalog, setCatalog] = useState(topics);
  const full = catalog.length >= TOPIC_MAX_COUNT;
  const [selected, setSelected] = useState<Topic | undefined>(full ? topics[0] : undefined);
  const [draft, setDraft] = useState(() => draftFor(selected));
  const [pending, setPending] = useState<Confirmation>();
  const [preview, setPreview] = useState<TopicPreview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const rows = useMemo(() => topicRows(catalog, selected), [catalog, selected]);
  const start = draftFor(selected);
  const dirty =
    draft.name !== start.name || draft.aliases !== start.aliases || draft.parent !== start.parent;
  const deleting = pending && "remove" in pending ? pending.remove : undefined;

  useEffect(() => {
    if (preview) return;
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, [preview]);
  useEffect(() => {
    if (preview || pending || busy) return;
    active.current?.scrollIntoView({ block: "nearest" });
    name.current?.focus();
  }, [selected, pending, busy, preview]);

  function select(target: Destination) {
    if (target === "close") return onClose();
    const topic = target === "new" ? undefined : target;
    setSelected(topic);
    setDraft(draftFor(topic));
    setStatus("");
    setError("");
  }

  function navigate(target: Destination) {
    if (busy || pending) return;
    if (target === selected || (target === "new" && !selected)) return name.current?.focus();
    if (dirty) setPending({ discard: target });
    else select(target);
  }

  function update(patch: Partial<typeof draft>) {
    setError("");
    setStatus("");
    setDraft({ ...draft, ...patch });
  }

  function suggest() {
    if (busy || dirty || pending || full) return;
    setError("");
    setStatus("");
    try {
      // Keep the suggestion counts and the final subset tied to one snapshot.
      setPreview({ bookmarks, catalog, suggestions: suggestTopics(bookmarks, catalog) });
    } catch {
      setError(t("organize_failed"));
    }
  }

  async function save(next: readonly Topic[], updated?: Topic) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await saveTopics(catalog, next);
    } catch (cause) {
      // Keep unsaved text available here, but fetch the new snapshot for
      // the next time the user opens the editor.
      if (cause instanceof TopicConflictError) onChange();
      setError(t("topics_failed"));
      return;
    } finally {
      setBusy(false);
    }
    setPreview(undefined);
    setCatalog(next);
    select(updated ?? "new");
    setStatus(updated ? t("components_flash_saved") : t("bookmarks_toast_deleted"));
    onChange();
  }

  function confirm() {
    if (!pending || busy) return;
    setPending(undefined);
    if ("discard" in pending) select(pending.discard);
    else void save(removeTopic(catalog, pending.remove));
  }

  if (preview) {
    return (
      <TopicReview
        preview={preview}
        busy={busy}
        error={error}
        onBack={() => {
          setPreview(undefined);
          setError("");
        }}
        onSave={(next, selected) => void save(next, selected)}
      />
    );
  }

  return (
    <dialog
      ref={dialog}
      aria-label={t("topics_title")}
      onCancel={(event) => {
        event.preventDefault();
        if (pending) setPending(undefined);
        else navigate("close");
      }}
      className="m-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-float backdrop:bg-scrim/60"
    >
      <form
        className="flex max-h-[90vh] flex-col"
        autoComplete="off"
        spellCheck={false}
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || pending || !dirty) return;
          const plan = planTopic(catalog, selected, draft);
          if (!plan) return setError(t("topics_invalid"));
          void save(plan.topics, plan.selected);
        }}
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3 md:px-6">
          <h2 className="flex-1 text-title font-semibold">{t("topics_title")}</h2>
          <span className="rounded-lg bg-control px-2 py-1 text-caption tabular-nums text-muted">
            {formatNumber(catalog.length)}
          </span>
          <IconButton
            type="button"
            size="sm"
            disabled={busy}
            aria-label={t("options_bookmarks_close_button")}
            onClick={() => (pending ? setPending(undefined) : navigate("close"))}
          >
            <Icon name="x" />
          </IconButton>
        </header>
        <div className="min-h-0 space-y-4 overflow-y-auto px-4 py-4 md:px-6 md:py-5">
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 basis-72 text-body leading-relaxed text-muted">
              {t("topics_help")}
            </p>
            <Button
              type="button"
              size="sm"
              disabled={busy || !!pending || dirty || full}
              leadingIcon={<Icon name="sparkles" className="shrink-0" />}
              onClick={suggest}
              className="!h-auto min-h-9 max-w-full !whitespace-normal !border-transparent !bg-accent-soft py-1.5 !text-accent-text enabled:hover:!border-link"
            >
              {t("topics_suggest")}
            </Button>
          </div>
          <fieldset
            disabled={busy || !!pending}
            className={rows.length ? "grid min-w-0 gap-4 md:grid-cols-3 md:gap-6" : "min-w-0"}
          >
            {rows.length > 0 && (
              <section aria-label={t("native_topics")} className="min-w-0 space-y-2">
                <Button
                  type="button"
                  size="sm"
                  fullWidth
                  disabled={full}
                  aria-pressed={!selected}
                  leadingIcon={<Icon name="plus" />}
                  onClick={() => navigate("new")}
                >
                  {t("topics_add")}
                </Button>
                {full && <p className="text-caption text-muted">{t("topics_limit")}</p>}
                <div className="max-h-28 space-y-1 overflow-y-auto p-1 md:max-h-64">
                  {rows.map(({ topic, path }) => (
                    <button
                      key={topic.name}
                      type="button"
                      ref={topic === selected ? active : undefined}
                      aria-label={topic.name}
                      aria-description={topic.parent ? path : undefined}
                      aria-pressed={topic === selected}
                      title={path}
                      onClick={() => navigate(topic)}
                      className={`block w-full rounded-xl px-3 py-2 text-start text-body ${FOCUS} ${topic === selected ? "bg-segment-on text-segment-on-ink" : "hover:bg-control"}`}
                    >
                      <span dir="auto" className="block truncate font-medium">
                        {topic.name}
                      </span>
                      {topic.parent && (
                        <span dir="auto" className="block truncate text-caption opacity-80">
                          {path}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            )}
            <div
              className={`min-w-0 space-y-4 text-body font-medium ${rows.length ? "md:col-span-2 md:border-s md:border-line md:ps-6" : ""}`}
            >
              <label className="block space-y-1.5">
                <span>{t("topics_name")}</span>
                <input
                  ref={name}
                  className={field}
                  dir="auto"
                  required
                  maxLength={TOPIC_MAX_CHARS}
                  value={draft.name}
                  onChange={(event) => update({ name: event.target.value })}
                />
              </label>
              <label className="block space-y-1.5">
                <span>{t("topics_aliases")}</span>
                <input
                  className={field}
                  dir="auto"
                  value={draft.aliases}
                  onChange={(event) => update({ aliases: event.target.value })}
                />
              </label>
              {selected && canKeepName(selected, draft) && (
                <label className="flex items-start gap-2 text-caption font-normal text-muted">
                  <input
                    type="checkbox"
                    className="mt-0.5 shrink-0 accent-accent"
                    checked={draft.keepName}
                    onChange={(event) => update({ keepName: event.target.checked })}
                  />
                  {t("topics_rename")}
                </label>
              )}
              <label className="block space-y-1.5">
                <span>{t("topics_parent")}</span>
                <select
                  value={draft.parent}
                  className={field}
                  onChange={(event) => update({ parent: event.target.value })}
                >
                  <option value="">{t("topics_root")}</option>
                  {rows
                    .filter((row) => row.canParent)
                    .map(({ topic, path }) => (
                      <option key={topic.name} value={topic.name}>
                        {path}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          </fieldset>
        </div>
        <footer className="shrink-0 space-y-2 border-t border-line px-4 py-3 md:px-6">
          {error && (
            <p role="alert" className="text-caption text-danger-ink">
              {error}
            </p>
          )}
          {pending && (
            <div role="alert" className="space-y-1 text-body">
              <p className="break-words font-medium">
                {deleting
                  ? t("bookmarks_delete_confirm_label", { title: deleting.name })
                  : t("folders_leave")}
              </p>
              {deleting && <p className="text-caption text-muted">{t("topics_delete")}</p>}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ConfirmActions
              armed={!!pending}
              armLabel={selected && !dirty && !busy ? t("bookmarks_delete") : undefined}
              onArm={() => selected && setPending({ remove: selected })}
              onCancel={() => setPending(undefined)}
              cancelLabel={t("bookmarks_backup_cancel")}
              confirmLabel={deleting ? t("bookmarks_delete_confirm") : t("folders_discard")}
              onConfirm={confirm}
              className="flex-wrap"
            />
            {!pending && (
              <>
                <span role="status" className="me-auto text-caption text-muted">
                  {status}
                </span>
                <Button type="submit" variant="primary" disabled={!dirty || busy}>
                  {busy ? t("common_working") : t("bookmarks_local_save")}
                </Button>
              </>
            )}
          </div>
        </footer>
      </form>
    </dialog>
  );
}
