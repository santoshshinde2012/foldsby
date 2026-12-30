import {
  applyFilingLearning,
  getFilingRulesForRecovery,
  undoFilingLearning,
  type FilingLearningChange,
} from "../../lib/bookmarks/db";
import type { Topic } from "../../lib/bookmarks/topic-catalog";
import { withTopicsLocked } from "../../lib/bookmarks/topic-store";
import { withBookmarkTagsLocked, type BookmarkTagRecord } from "../../lib/bookmarks/tags";
import { singletonPathAllowed } from "./singleton-path";
import { isRuleLive } from "../../shared/bookmarks";
import { readContexts, saveContexts } from "../../lib/bookmarks/folder-context";
import { getManagerData, type ManagerFolder } from "../../lib/bookmarks/manager";
import { withBookmarkOperation } from "../../lib/bookmarks/operation-lock";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { hasConsent } from "../consent";
import { withSaveLock } from "../suggestions/session";
import { redirectedRules } from "./drafts";
import { applyFolders, checkReviewedTree, undoFolders, type FolderEdit } from "./refactor";

export interface PersonalEvidence {
  topics: readonly Topic[];
  folders: ReadonlySet<string>;
}

interface FolderBatch {
  personal?: PersonalEvidence;
  evidence?: readonly ManagerBookmark[] | undefined;
  singletons?: ReadonlyMap<string, string>;
  snapshot: readonly ManagerFolder[];
  edits: readonly FolderEdit[];
  contexts: ReadonlyMap<string, string>;
  keywords: ReadonlyMap<string, string>;
}
export interface AppliedBatch {
  native: Awaited<ReturnType<typeof applyFolders>> | null;
  rules: FilingLearningChange[];
  before: ReadonlyMap<string, string>;
  after: ReadonlyMap<string, string>;
}

export class BatchError extends Error {
  constructor(readonly code: "stale" | "rollback-incomplete") {
    super(code);
  }
}

// Run compensations in reverse order. Chrome does not provide a transaction
// spanning bookmark edits, the rule ledger, and local folder descriptions.
async function coordinated<T>(
  operation: (onFailure: (fn: () => Promise<void>) => void) => Promise<T>,
): Promise<T> {
  const rollback: (() => Promise<void>)[] = [];
  try {
    return await operation((fn) => rollback.unshift(fn));
  } catch (error) {
    let incomplete = false;
    for (const undo of rollback) {
      try {
        await undo();
      } catch {
        incomplete = true;
      }
    }
    if (incomplete) throw new BatchError("rollback-incomplete");
    throw error;
  }
}

async function checkContextTargets(
  snapshot: readonly ManagerFolder[],
  keywords: ReadonlyMap<string, string>,
  evidence: readonly ManagerBookmark[] | undefined,
  native: boolean,
) {
  if (!keywords.size) return;
  if (evidence) {
    const reviewed = new Map(snapshot.map((f) => [f.id, f]));
    if (reviewed.size !== snapshot.length) throw new BatchError("stale");
    for (const id of keywords.keys()) {
      const folder = reviewed.get(id);
      if (!folder || folder.unmodifiable) throw new BatchError("stale");
    }
    // A mixed batch verifies every folder on the locked native read.
    if (!native) checkReviewedTree(await getManagerData(), reviewed, evidence);
    return;
  }
  const current = new Map((await getManagerData()).folders.map((f) => [f.id, f]));
  for (const f of snapshot) {
    if (!keywords.has(f.id)) continue;
    const now = current.get(f.id);
    if (
      !now ||
      now.path !== f.path ||
      now.parentId !== f.parentId ||
      now.syncing !== f.syncing ||
      now.unmodifiable
    )
      throw new BatchError("stale");
  }
}

// The native tree cannot tell us when another tab changes a label used
// by a reviewed proposal. Recheck only the relevant private inputs.
function checkPersonalEvidence(
  personal: PersonalEvidence,
  pages: readonly ManagerBookmark[],
  topics: readonly Topic[],
  tags: readonly BookmarkTagRecord[],
) {
  if (JSON.stringify(personal.topics) !== JSON.stringify(topics)) throw new BatchError("stale");
  const current = new Map(tags.map((row) => [row.bookmarkId, row]));
  for (const page of pages) {
    if (!personal.folders.has(page.parentId)) continue;
    const record = current.get(page.id);
    const active = record?.url === page.url ? record.tags : [];
    if (JSON.stringify(page.tags ?? []) !== JSON.stringify(active)) throw new BatchError("stale");
  }
}

// Enter after the final tree read. Hold both locks through the write in
// the same order as backup restore (contexts, then tags, then topics).
function personalGuard(personal: PersonalEvidence, pages: readonly ManagerBookmark[]) {
  return <T>(write: () => Promise<T>) =>
    withBookmarkTagsLocked((tags) =>
      withTopicsLocked(async (topics) => {
        checkPersonalEvidence(personal, pages, topics, tags);
        if (!(await hasConsent())) throw new BatchError("stale");
        return write();
      }),
    );
}

export function applyBatch(batch: FolderBatch): Promise<AppliedBatch> {
  // A queued worker event can hold the save lock. Preserve the evidence the
  // user actually approved even if the caller refreshes its view meanwhile.
  const { snapshot, edits, contexts, keywords, evidence } = batch.evidence
    ? {
        snapshot: batch.snapshot.map((f) => ({ ...f })),
        edits: batch.edits.map((e) => ({ ...e })),
        contexts: new Map(batch.contexts),
        keywords: new Map(batch.keywords),
        evidence: batch.evidence.map((page) =>
          page.tags ? { ...page, tags: [...page.tags] } : { ...page },
        ),
      }
    : batch;
  const singletons = new Map(batch.singletons);
  const personal = batch.personal && {
    topics: structuredClone(batch.personal.topics),
    folders: new Set(batch.personal.folders),
  };
  const apply = () =>
    coordinated(async (onFailure) => {
      if (evidence && !(await hasConsent())) throw new BatchError("stale");
      if (personal && !evidence) throw new BatchError("stale");
      const guard = personal && evidence ? personalGuard(personal, evidence) : undefined;
      await checkContextTargets(snapshot, keywords, evidence, edits.length > 0);
      const before = new Map([...keywords.keys()].map((id) => [id, contexts.get(id) ?? ""]));
      const ledger = edits.length || singletons.size ? await getFilingRulesForRecovery() : [];
      if (singletons.size) {
        const allowed = singletonPathAllowed(
          new Map(snapshot.map((f) => [f.id, f])),
          await readContexts(snapshot),
          ledger.filter(isRuleLive).map((rule) => rule.folderName),
        );
        for (const [id, name] of singletons)
          if (!evidence || !allowed(id, name)) throw new BatchError("stale");
      }
      const rules = edits.length ? redirectedRules(snapshot, edits, ledger) : [];
      const native = edits.length ? await applyFolders(snapshot, edits, evidence, guard) : null;
      if (native) onFailure(() => undoFolders(native));
      if (rules.length) {
        await applyFilingLearning(rules);
        onFailure(() => undoFilingLearning(rules));
      }
      if (keywords.size) {
        if (evidence && !(await hasConsent())) throw new BatchError("stale");
        await saveContexts(contexts, keywords, guard);
      }
      return { native, rules, before, after: keywords };
    });
  // Native edits lock inside applyFolders. Keyword-only suggestions need
  // the same protection from a concurrent filing during review and save.
  return withSaveLock(() => (evidence && !edits.length ? withBookmarkOperation(apply) : apply()));
}

export function undoBatch({ native, rules, after, before }: AppliedBatch): Promise<void> {
  return withSaveLock(() =>
    coordinated(async (onFailure) => {
      if (before.size) {
        await saveContexts(after, before);
        onFailure(() => saveContexts(before, after));
      }
      if (rules.length) {
        await undoFilingLearning(rules);
        onFailure(() => applyFilingLearning(rules));
      }
      if (native) await undoFolders(native);
    }),
  );
}
