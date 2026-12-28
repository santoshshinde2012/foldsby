import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/icons";
import { Button, IconButton } from "../../components/ui/Button";
import { formatNumber, t } from "../../i18n";
import type { LibraryData } from "../library-data";
import { Preferences } from "../suggestions/Preferences";
import { initiallySkipped, selectedDrafts } from "./analysis";
import { useSuggestions } from "./useSuggestions";
import { FolderEditor } from "./FolderEditor";
import { applyBatch, undoBatch, type AppliedBatch } from "./changes";
import { editsFor, original, type Draft } from "./drafts";
import { planFolders } from "./refactor";

const SuggestionReview = lazy(() =>
  import("./SuggestionReview").then((module) => ({ default: module.SuggestionReview })),
);
const CleanupReview = lazy(() =>
  import("./CleanupReview").then((module) => ({ default: module.CleanupReview })),
);

function message(code: unknown) {
  switch (code) {
    case "cycle":
      return t("folders_cycle");
    case "invalid":
      return t("folders_invalid");
    case "conflict":
      return t("folders_conflict");
    case "protected":
    case "stale":
      return t("folders_stale");
    case "pending":
      return t("folders_pending");
    case "rollback-incomplete":
      return t("folders_partial");
    default:
      return t("folders_failed");
  }
}

type Page = "cleanup" | "suggest" | "edit" | "review" | "saved" | "undone" | "discard";

export function Settings({
  data,
  initial,
  onChange,
  onClose,
}: {
  data: LibraryData;
  initial: string | null;
  onChange: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [snapshot, setSnapshot] = useState(data);
  const { rows, keys, loading, failed } = useSuggestions(snapshot);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set());
  // Capture the reviewed one-page sources with the draft, independently
  // of the background organizer scan and any subsequent manual edits.
  const [assisted, setAssisted] = useState<{ singletons: ReadonlyMap<string, string> }>();
  const selected = keys.length - skipped.size;
  const [drafts, setDrafts] = useState<ReadonlyMap<string, Draft>>(() => new Map());
  const [page, setPage] = useState<Page>("edit");
  const [preferences, setPreferences] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<AppliedBatch>();
  const { edits, keywords } = useMemo(
    () => editsFor(snapshot.folders, snapshot.contexts, drafts),
    [snapshot, drafts],
  );
  const plan = useMemo(() => planFolders(snapshot.folders, edits), [snapshot, edits]);
  const dirty = edits.length > 0 || keywords.size > 0;
  const final = page === "saved" || page === "undone";
  const preview = useMemo(() => {
    const paths = new Map(plan.changes.map((change) => [change.id, change]));
    return snapshot.folders
      .filter((f) => paths.has(f.id) || keywords.has(f.id))
      .map((f) => ({ folder: f, change: paths.get(f.id) }));
  }, [snapshot, keywords, plan]);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  function update(rows: Draft[]) {
    setError("");
    setDrafts((current) => {
      const next = new Map(current);
      for (const row of rows) next.set(row.id, row);
      return next;
    });
  }
  function choose(skip: ReadonlySet<string>) {
    setError("");
    setSkipped(skip);
    const next = selectedDrafts(snapshot, rows, skip);
    const singletons = new Map<string, string>();
    for (const row of rows) {
      if (row.pages === 1 && row.name && next.has(row.id)) singletons.set(row.id, row.name);
    }
    setAssisted({ singletons });
    setDrafts(next);
  }
  function previewTopics(topics: ReadonlyMap<string, string>) {
    if (page !== "cleanup" || busy || dirty || !topics.size) return;
    const next = new Map<string, Draft>();
    const singletons = new Map<string, string>();
    for (const folder of snapshot.folders) {
      const context = topics.get(folder.id);
      if (!context || snapshot.contexts.has(folder.id)) continue;
      next.set(folder.id, { ...original(folder, snapshot.contexts), context });
      singletons.set(folder.id, folder.name);
    }
    if (next.size !== topics.size) {
      setError(t("folders_stale"));
      return;
    }
    setError("");
    setDrafts(next);
    setAssisted({ singletons });
    setPage("review");
  }
  function clear() {
    setError("");
    setAssisted(undefined);
    setDrafts(new Map());
  }
  function close() {
    if (busy) return;
    if (!dirty || final || page === "suggest") onClose();
    else if (page === "discard") setPage("edit");
    else {
      setPreferences(false);
      setPage("discard");
    }
  }
  async function perform() {
    if (busy || plan.error || !dirty) return;
    setError("");
    setBusy(true);
    try {
      if (receipt) {
        await undoBatch(receipt);
        setPage("undone");
      } else {
        setReceipt(
          await applyBatch({
            snapshot: snapshot.folders,
            evidence: assisted ? snapshot.bookmarks : undefined,
            ...assisted,
            edits,
            contexts: snapshot.contexts,
            keywords,
          }),
        );
        setPage("saved");
      }
    } catch (reason) {
      setError(
        message(reason && typeof reason === "object" && "code" in reason ? reason.code : null),
      );
    } finally {
      setBusy(false);
      onChange();
    }
  }
  useEffect(() => {
    // Keep the reviewed snapshot on the confirmation page so Undo still shows
    // the applied paths. Refresh after Undo and while cleanup is open.
    if (page === "undone" || page === "cleanup") setSnapshot(data);
  }, [data, page]);
  const heading = preferences
    ? t("folders_preferences")
    : page === "cleanup"
      ? t("cleanup_title")
      : page === "suggest"
        ? t("organize_title")
        : page === "discard"
          ? t("folders_leave")
          : page === "review"
            ? t("folders_preview")
            : t("folders_title");
  return (
    <dialog
      ref={dialog}
      className="m-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-float backdrop:bg-scrim/60"
      aria-label={t("popup_tile_settings_title")}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="flex max-h-[90vh] flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 md:px-7">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-segment-on text-segment-on-ink">
              <Icon name={preferences ? "settings" : page === "suggest" ? "sparkles" : "folder"} />
            </span>
            <div className="min-w-0 break-words">
              <h2 className="text-title font-semibold tracking-tight">{heading}</h2>
              {page === "suggest" && rows.length > 0 && (
                <p className="mt-0.5 text-caption text-muted">{t("organize_intro")}</p>
              )}
              {page === "edit" && !preferences && (
                <p className="mt-0.5 text-caption text-muted">{t("folders_intro")}</p>
              )}
            </div>
          </div>
          {page === "edit" && (
            <Button variant="ghost" size="sm" onClick={() => setPreferences(!preferences)}>
              {t(preferences ? "folders_title" : "folders_preferences")}
            </Button>
          )}
          {page === "cleanup" && (
            <Button
              variant="ghost"
              size="sm"
              aria-label={t("folders_back")}
              title={t("folders_back")}
              leadingIcon={<Icon name="chevron-right" className="rotate-180" />}
              onClick={() => {
                setError("");
                setPage("edit");
              }}
            >
              <span className="hidden sm:inline">{t("folders_back")}</span>
            </Button>
          )}
          <IconButton
            size="sm"
            aria-label={t("options_bookmarks_close_button")}
            disabled={busy}
            onClick={close}
          >
            <Icon name="x" />
          </IconButton>
        </header>
        {preferences ? (
          <div className="mx-auto w-full max-w-xl overflow-auto px-6 py-8">
            <Preferences />
          </div>
        ) : page === "edit" ? (
          <FolderEditor
            data={snapshot}
            drafts={drafts}
            update={update}
            initial={assisted ? (drafts.keys().next().value ?? initial) : initial}
          />
        ) : page === "cleanup" ? (
          <Suspense fallback={<p className="p-6 text-body text-muted">{t("common_working")}</p>}>
            <CleanupReview snapshot={snapshot} onChange={onChange} previewTopics={previewTopics} />
          </Suspense>
        ) : page === "suggest" ? (
          <Suspense fallback={<p className="p-6 text-body text-muted">{t("common_working")}</p>}>
            <SuggestionReview
              {...{ snapshot, rows, keys, skipped, busy }}
              paths={plan.changes}
              change={choose}
            />
          </Suspense>
        ) : page === "discard" ? null : (
          <div className="min-h-0 overflow-y-auto px-6 py-5 text-body">
            <p role="status" className="mb-4 rounded-xl bg-surface p-3 text-lead font-medium">
              {t(
                page === "saved"
                  ? "folders_done"
                  : page === "undone"
                    ? "folders_undone"
                    : edits.length
                      ? "folders_warning"
                      : "folders_help",
              )}
            </p>
            {page !== "undone" && (
              <ul className="divide-y divide-line">
                {preview.map(({ folder, change }) => (
                  <li key={folder.id} className="space-y-1 break-words py-3">
                    {change && (
                      <div dir="auto" className="text-caption text-muted">
                        {change.before}
                      </div>
                    )}
                    <div className="flex items-center gap-2 font-medium">
                      <Icon name="folder" className="shrink-0 text-link" />
                      <span dir="auto">{change?.after ?? folder.path}</span>
                    </div>
                    {keywords.has(folder.id) && (
                      <div className="text-muted">
                        <span className="font-medium">{t("folders_context")}</span>
                        {snapshot.contexts.has(folder.id) && (
                          <del className="ms-2" dir="auto">
                            {snapshot.contexts.get(folder.id)}
                          </del>
                        )}
                        <span dir="auto" className="ms-2 text-ink">
                          {keywords.get(folder.id) || t("folders_remove_context")}
                        </span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {(error || (!preferences && (page === "edit" || page === "suggest") && plan.error)) && (
          <p role="alert" className="mx-5 mb-3 rounded-xl bg-warn-soft p-3 text-body text-warn-ink">
            {error || message(plan.error)}
          </p>
        )}
        {page === "suggest" && !!rows.length && (
          <p className="border-t border-line px-5 py-3 text-caption text-muted md:px-7">
            {t("folders_warning")}
          </p>
        )}
        {page !== "cleanup" && (
          <footer
            className={`flex flex-wrap items-center justify-end gap-2 border-line px-5 py-4 md:px-7 ${page === "suggest" && rows.length ? "pt-0" : "border-t"}`}
          >
            {preferences ? (
              <Button onClick={() => setPreferences(false)}>{t("folders_back")}</Button>
            ) : page === "edit" ? (
              <>
                {!dirty && (
                  <Button leadingIcon={<Icon name="folder" />} onClick={() => setPage("cleanup")}>
                    {t("cleanup_review")}
                  </Button>
                )}
                {dirty ? (
                  <Button variant="ghost" onClick={clear}>
                    {t("folders_clear")}
                  </Button>
                ) : loading || failed ? (
                  <span role="status" className="text-caption text-muted">
                    {t(loading ? "organize_scanning" : "organize_failed")}
                  </span>
                ) : (
                  <Button
                    variant={keys.length ? "primary" : "secondary"}
                    leadingIcon={<Icon name="sparkles" />}
                    onClick={() => {
                      choose(initiallySkipped(rows));
                      setPage("suggest");
                    }}
                  >
                    {t("organize_action")}
                    {keys.length ? " · " + formatNumber(keys.length) : ""}
                  </Button>
                )}
                {dirty && (
                  <Button
                    variant="primary"
                    disabled={!dirty || !!plan.error}
                    onClick={() => setPage("review")}
                  >
                    {t("folders_preview")}
                    {preview.length ? " · " + preview.length : ""}
                  </Button>
                )}
              </>
            ) : page === "suggest" ? (
              <>
                <Button
                  variant="ghost"
                  className="me-auto"
                  disabled={busy}
                  onClick={() => {
                    clear();
                    setPage("edit");
                  }}
                >
                  {t("folders_back")}
                </Button>
                {!!rows.length && (
                  <>
                    <Button disabled={busy || !dirty} onClick={() => setPage("edit")}>
                      {t("organize_edit")}
                    </Button>
                    <Button
                      variant="primary"
                      disabled={busy || !dirty || !!plan.error}
                      onClick={() => void perform()}
                    >
                      {busy
                        ? t("common_working")
                        : t("organize_apply") + " · " + formatNumber(selected)}
                    </Button>
                  </>
                )}
              </>
            ) : page === "discard" ? (
              <>
                <Button onClick={() => setPage("edit")}>{t("folders_back")}</Button>
                <Button variant="danger" onClick={onClose}>
                  {t("folders_discard")}
                </Button>
              </>
            ) : page === "review" ? (
              <>
                <Button
                  disabled={busy}
                  onClick={() => {
                    setError("");
                    setPage("edit");
                  }}
                >
                  {t("folders_back")}
                </Button>
                <Button variant="primary" disabled={busy} onClick={() => void perform()}>
                  {t(busy ? "common_working" : "folders_apply")}
                </Button>
              </>
            ) : (
              <>
                {page === "saved" && (
                  <Button disabled={busy} onClick={() => void perform()}>
                    {t("bookmarks_toast_undo")}
                  </Button>
                )}
                <Button variant="primary" disabled={busy} onClick={onClose}>
                  {t(page === "saved" ? "folders_keep" : "options_bookmarks_close_button")}
                </Button>
              </>
            )}
          </footer>
        )}
      </div>
    </dialog>
  );
}
