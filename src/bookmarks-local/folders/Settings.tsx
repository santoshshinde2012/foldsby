import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/icons";
import { Button, IconButton } from "../../components/ui/Button";
import { formatNumber, t } from "../../i18n";
import type { LibraryData } from "../library-data";
import { Preferences } from "../suggestions/Preferences";
import { initiallySkipped, selectedDrafts } from "./analysis";
import { useSuggestions } from "./useSuggestions";
import { FolderChangeSummary } from "./FolderChangeSummary";
import { FolderEditor } from "./FolderEditor";
import { applyBatch, undoBatch, type AppliedBatch, type PersonalEvidence } from "./changes";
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

type Page =
  | "scanning"
  | "cleanup"
  | "suggest"
  | "edit"
  | "review"
  | "confirm"
  | "saved"
  | "undone"
  | "discard";

function SettingsSections({
  preferences,
  select,
}: {
  preferences: boolean;
  select: (showPreferences: boolean) => void;
}) {
  return (
    <div
      role="group"
      aria-label={t("popup_tile_settings_title")}
      className="order-last flex w-full min-w-0 gap-1 rounded-xl bg-raised p-1 sm:order-none sm:w-auto sm:max-w-[70%]"
    >
      {(
        [
          ["folders_title", "folder", false],
          ["folders_preferences", "settings", true],
        ] as const
      ).map(([label, icon, showPreferences]) => (
        <button
          type="button"
          key={label}
          aria-pressed={preferences === showPreferences}
          onClick={() => select(showPreferences)}
          className="flex min-h-8 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-2 py-1 text-caption font-medium text-muted hover:text-ink aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm sm:flex-initial sm:px-3"
        >
          <Icon name={icon} className="hidden shrink-0 sm:block" />
          <span className="min-w-0 break-words">{t(label)}</span>
        </button>
      ))}
    </div>
  );
}

export function Settings({
  data,
  initial,
  start = "edit",
  onChange,
  onClose,
}: {
  data: LibraryData;
  initial: string | null;
  start?: "edit" | "suggest" | "cleanup";
  onChange: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [snapshot, setSnapshot] = useState(data);
  const [page, setPage] = useState<Page>(start === "suggest" ? "scanning" : start);
  const { rows, keys, loading, failed } = useSuggestions(snapshot, page !== "cleanup");
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set());
  // Capture the reviewed one-page sources with the draft, independently
  // of the background organizer scan and any subsequent manual edits.
  const [assisted, setAssisted] = useState<{
    singletons: ReadonlyMap<string, string>;
    personal?: PersonalEvidence;
  }>();
  const selected = keys.length - skipped.size;
  const [drafts, setDrafts] = useState<ReadonlyMap<string, Draft>>(() => new Map());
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
  const choose = useCallback(
    (skip: ReadonlySet<string>) => {
      setError("");
      setSkipped(skip);
      const next = selectedDrafts(snapshot, rows, skip);
      const singletons = new Map<string, string>();
      for (const row of rows) {
        if (row.pages === 1 && row.name && next.has(row.id)) singletons.set(row.id, row.name);
      }
      const folders = new Set(
        rows.filter((row) => row.personal && next.has(row.id)).map((row) => row.id),
      );
      setAssisted(
        folders.size
          ? { singletons, personal: { folders, topics: snapshot.topics ?? [] } }
          : { singletons },
      );
      setDrafts(next);
    },
    [rows, snapshot],
  );
  useEffect(() => {
    if (page !== "scanning" || loading) return;
    if (failed) {
      setPage("edit");
      return;
    }
    choose(initiallySkipped(rows));
    setPage("suggest");
  }, [page, loading, failed, choose, rows]);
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
    if (!dirty || final || page === "suggest" || page === "confirm") onClose();
    else if (page === "discard") setPage("edit");
    else {
      setPreferences(false);
      setPage("discard");
    }
  }
  async function perform() {
    if (busy || plan.error || !dirty || !["confirm", "review", "saved"].includes(page)) return;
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
  const heading =
    page === "edit"
      ? t("popup_tile_settings_title")
      : page === "cleanup"
        ? t("cleanup_title")
        : page === "suggest" || page === "scanning"
          ? t("organize_title")
          : page === "discard"
            ? t("folders_leave")
            : page === "review" || page === "confirm"
              ? t("folders_preview")
              : t("folders_title");
  return (
    <dialog
      ref={dialog}
      className="m-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-float backdrop:bg-scrim/60"
      aria-label={start === "edit" ? t("popup_tile_settings_title") : heading}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="flex max-h-[90vh] flex-col overflow-y-auto overscroll-contain">
        <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3 sm:flex-nowrap sm:px-6 sm:py-4">
          <h2 className="min-w-0 flex-1 break-words text-heading font-semibold leading-snug tracking-tight sm:text-title">
            {heading}
          </h2>
          {page === "edit" && (
            <SettingsSections preferences={preferences} select={setPreferences} />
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
            title={t("options_bookmarks_close_button")}
            disabled={busy}
            onClick={close}
          >
            <Icon name="x" />
          </IconButton>
        </header>
        {page === "suggest" && !!rows.length && (
          <p className="max-h-[18vh] shrink-0 overflow-y-auto px-4 pt-3 text-caption leading-relaxed text-muted sm:px-6">
            {t("organize_intro")}
          </p>
        )}
        {page === "scanning" ? (
          <p
            role="status"
            className="flex items-center justify-center gap-2 px-6 py-12 text-body text-muted"
          >
            <Icon name="sparkles" className="shrink-0 text-accent-text motion-safe:animate-pulse" />
            {t("organize_scanning")}
          </p>
        ) : page === "edit" ? (
          <>
            {/* Preserve the current folder, filter and scroll position during a preferences visit. */}
            <div className={preferences ? "hidden" : "flex min-h-0 flex-col"}>
              <FolderEditor
                data={snapshot}
                drafts={drafts}
                update={update}
                initial={assisted ? (drafts.keys().next().value ?? initial) : initial}
              />
            </div>
            {preferences && (
              <div className="min-h-0 overflow-y-auto px-4 pb-5 sm:px-6 sm:pb-6">
                <div className="mx-auto max-w-2xl">
                  <Preferences />
                </div>
              </div>
            )}
          </>
        ) : page === "cleanup" ? (
          <Suspense fallback={<p className="p-6 text-body text-muted">{t("common_working")}</p>}>
            <CleanupReview
              preferNative={start === "cleanup"}
              snapshot={snapshot}
              onChange={onChange}
              previewTopics={previewTopics}
            />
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
          <div key={page} className="min-h-0 overflow-y-auto px-4 py-4 text-body sm:px-6">
            {page !== "undone" && (
              <FolderChangeSummary
                folders={snapshot.folders}
                edits={edits}
                keywords={keywords.size}
              />
            )}
            <p
              role="status"
              className="flex items-start gap-2.5 rounded-lg bg-canvas p-3 text-caption leading-relaxed text-muted"
            >
              <Icon
                name={final ? "check" : "info"}
                className={`mt-0.5 shrink-0 ${final ? "text-success" : "text-accent-text"}`}
              />
              {t(
                page === "saved"
                  ? "folders_done"
                  : page === "undone"
                    ? "folders_undone"
                    : edits.length
                      ? "folders_warning"
                      : page === "confirm"
                        ? "organize_no_native"
                        : "folders_help",
              )}
            </p>
            {page !== "undone" && (
              <ul className="divide-y divide-line">
                {preview.map(({ folder, change }) => (
                  <li key={folder.id} className="space-y-2 break-words py-4 last:pb-1">
                    {change ? (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-4">
                        <div className="space-y-1 text-muted">
                          <p className="text-micro font-medium">{t("organize_before")}</p>
                          <bdi className="block">{change.before}</bdi>
                        </div>
                        <Icon name="chevron-right" className="mt-6 hidden text-faint sm:block" />
                        <div className="space-y-1">
                          <p className="text-micro font-medium text-accent-text">
                            {t("organize_after")}
                          </p>
                          <bdi className="block font-semibold">{change.after}</bdi>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 font-medium">
                        <Icon name="folder" className="shrink-0 text-accent-text" />
                        <bdi className="min-w-0">{folder.path}</bdi>
                      </div>
                    )}
                    {keywords.has(folder.id) && (
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-caption leading-relaxed text-muted">
                        <span className="font-medium">{t("folders_context")}</span>
                        {snapshot.contexts.has(folder.id) && (
                          <del className="min-w-0" dir="auto">
                            {snapshot.contexts.get(folder.id)}
                          </del>
                        )}
                        <bdi className="min-w-0 font-medium text-accent-text">
                          {keywords.get(folder.id) || t("folders_remove_context")}
                        </bdi>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {(error || (!preferences && (page === "edit" || page === "suggest") && plan.error)) && (
          <p
            role="alert"
            className="mx-4 my-2 max-h-[20vh] shrink-0 overflow-y-auto rounded-lg bg-warn-soft p-3 text-caption text-warn-ink sm:mx-6"
          >
            {error || message(plan.error)}
          </p>
        )}
        {page === "suggest" && !!rows.length && (
          <p className="flex max-h-[18vh] shrink-0 items-start gap-2 overflow-y-auto border-t border-line px-4 py-3 text-caption leading-relaxed text-muted sm:px-6">
            <Icon name="info" className="mt-0.5 shrink-0" />
            {t(dirty && !edits.length ? "organize_no_native" : "folders_warning")}
          </p>
        )}
        {page !== "scanning" && page !== "cleanup" && (
          <footer
            className={`flex shrink-0 flex-wrap items-center justify-end gap-2 border-line px-4 pb-3 sm:px-6 sm:pb-4 [&_button]:max-w-full [&_button]:!h-auto [&_button]:min-h-10 [&_button]:!whitespace-normal [&_button]:py-2 ${page === "suggest" && rows.length ? "pt-0" : "border-t pt-3 sm:pt-4"}`}
          >
            {preferences ? (
              <Button
                variant="ghost"
                leadingIcon={<Icon name="chevron-right" className="rotate-180" />}
                onClick={() => setPreferences(false)}
              >
                {t("folders_back")}
              </Button>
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
                    trailingIcon={<Icon name="chevron-right" className="shrink-0" />}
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
                      trailingIcon={<Icon name="chevron-right" className="shrink-0" />}
                      onClick={() => setPage("confirm")}
                    >
                      {t("folders_preview") + " · " + formatNumber(selected)}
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
            ) : page === "review" || page === "confirm" ? (
              <>
                <Button
                  disabled={busy}
                  onClick={() => {
                    setError("");
                    setPage(page === "confirm" ? "suggest" : "edit");
                  }}
                >
                  {t(page === "confirm" ? "organize_back" : "folders_back")}
                </Button>
                <Button
                  variant="primary"
                  disabled={busy || !dirty || !!plan.error}
                  onClick={() => void perform()}
                >
                  {busy
                    ? t("common_working")
                    : page === "confirm"
                      ? t("organize_apply") + " · " + formatNumber(selected)
                      : t("folders_apply")}
                </Button>
              </>
            ) : (
              <>
                {page === "saved" && (
                  <Button
                    disabled={busy}
                    leadingIcon={<Icon name="rotate-ccw" />}
                    onClick={() => void perform()}
                  >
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
