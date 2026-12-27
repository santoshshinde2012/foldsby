import {
  applyFilingLearning,
  getFilingRulesForRecovery,
  undoFilingLearning,
  type FilingLearningChange,
} from "../../lib/bookmarks/db";
import { saveContexts } from "../../lib/bookmarks/folder-context";
import { getManagerData, type ManagerFolder } from "../../lib/bookmarks/manager";
import { withSaveLock } from "../suggestions/session";
import { redirectedRules } from "./drafts";
import { applyFolders, undoFolders, type FolderEdit } from "./refactor";

interface FolderBatch {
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
) {
  if (!keywords.size) return;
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

export function applyBatch({
  snapshot,
  edits,
  contexts,
  keywords,
}: FolderBatch): Promise<AppliedBatch> {
  return withSaveLock(() =>
    coordinated(async (onFailure) => {
      await checkContextTargets(snapshot, keywords);
      const before = new Map([...keywords.keys()].map((id) => [id, contexts.get(id) ?? ""]));
      const rules = edits.length
        ? redirectedRules(snapshot, edits, await getFilingRulesForRecovery())
        : [];
      const native = edits.length ? await applyFolders(snapshot, edits) : null;
      if (native) onFailure(() => undoFolders(native));
      if (rules.length) {
        await applyFilingLearning(rules);
        onFailure(() => undoFilingLearning(rules));
      }
      if (keywords.size) await saveContexts(contexts, keywords);
      return { native, rules, before, after: keywords };
    }),
  );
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
