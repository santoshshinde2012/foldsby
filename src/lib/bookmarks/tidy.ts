import {
  deriveBookmarkContext,
  filingKeysFor,
  type FilingRule,
  type FilingRuleScope,
} from "@/shared";
import {
  applyFilingLearning,
  getFilingRulesForRecovery,
  namesFolder,
  planTaughtFilingLearning,
  restoreFilingRules,
  undoFilingLearning,
  type FilingLearningChange,
  type RuleRestore,
} from "./db";
import { saveTidyUndo, suppressMovedLearningForRecovery } from "./pending-undo";
import type { TidyMove } from "./structure";

export interface TidyUndoEntry {
  bookmarkId: string;
  /** Where the link was, for the move back. */
  parentId: string;
  index: number;
  /** The folder this tidy moved it into, and taught. */
  folderName: string;
  keys: { scope: FilingRuleScope; key: string }[];
  /** Each key's ledger row before the tidy, null for none, in `keys` order. */
  before: (FilingRule | null)[];
  destinationId?: string | undefined;
  title?: string | undefined;
  url?: string | undefined;
  /** Stored once on the first entry; retained until every move is recovered. */
  learning?: FilingLearningChange[] | undefined;
  restored?: boolean | undefined;
}

/** What one Apply did, as Undo needs it. Plain data, so it can be parked in
 *  session storage and survive a reload of Settings. */
export interface TidyUndo {
  at: number;
  entries: TidyUndoEntry[];
}

/** Move each link into its destination and remember it there. A link deleted
 *  or already moved since the preview is skipped. */
export async function applyTidy(moves: readonly TidyMove[], now = Date.now()): Promise<TidyUndo> {
  const rules = await getFilingRulesForRecovery();
  const entries: TidyUndoEntry[] = [];
  for (const move of moves) {
    try {
      const node = (await chrome.bookmarks.get(move.bookmarkId))[0];
      const destination = (await chrome.bookmarks.get(move.toFolderId))[0];
      if (
        !node?.url ||
        node.unmodifiable ||
        !node.parentId ||
        node.parentId !== move.fromFolderId ||
        node.title !== move.title ||
        (move.url !== undefined && node.url !== move.url) ||
        node.parentId === move.toFolderId ||
        !destination ||
        destination.url !== undefined ||
        destination.unmodifiable ||
        destination.title !== move.toFolderName
      )
        continue;
      const from = { parentId: node.parentId, index: node.index ?? 0 };
      const keys = filingKeysFor(deriveBookmarkContext(node.title ?? "", node.url));
      entries.push({
        bookmarkId: move.bookmarkId,
        ...from,
        folderName: move.toFolderName,
        destinationId: move.toFolderId,
        title: node.title,
        url: node.url,
        keys,
        before: keys.map(
          ({ scope, key }) => rules.find((r) => r.scope === scope && r.key === key) ?? null,
        ),
      });
    } catch {
      // Gone since the preview. The rest still move.
    }
  }
  if (entries.length === 0) return { at: now, entries };
  const journal = { at: now, entries };
  // A reload between native calls must still have the original positions.
  if (!(await saveTidyUndo(journal))) throw new Error("Could not save bookmark recovery");
  const accepted: TidyUndoEntry[] = [];
  for (const entry of entries) {
    try {
      const node = (await chrome.bookmarks.get(entry.bookmarkId))[0];
      if (
        !node ||
        node.parentId !== entry.parentId ||
        node.title !== entry.title ||
        node.url !== entry.url
      )
        continue;
      await suppressMovedLearningForRecovery(entry.bookmarkId);
      await chrome.bookmarks.move(entry.bookmarkId, { parentId: entry.destinationId! });
      accepted.push(entry);
    } catch {
      /* Each planned source remains recoverable in the journal. */
    }
  }
  const result: TidyUndo = { at: now, entries: accepted };
  if (accepted.length > 0) {
    accepted[0]!.learning = planTaughtFilingLearning(
      await getFilingRulesForRecovery(),
      accepted.map((entry) => ({ keys: entry.keys, folderName: entry.folderName })),
      now,
    );
    if (!(await saveTidyUndo(result))) throw new Error("Could not save bookmark recovery");
    await applyFilingLearning(accepted[0]!.learning!);
  }
  return result;
}

export async function undoTidyWithRecovery(
  undo: TidyUndo,
): Promise<{ restored: number; remaining: TidyUndo }> {
  const back: TidyUndoEntry[] = [];
  const entries = undo.entries.map((entry) => ({ ...entry }));
  const ordered = entries.every((entry) => entry.destinationId !== undefined)
    ? [...entries].sort((a, b) => a.parentId.localeCompare(b.parentId) || a.index - b.index)
    : [...entries].reverse();
  for (const entry of ordered) {
    try {
      if (entry.restored) continue;
      if (entry.destinationId) {
        const node = (await chrome.bookmarks.get(entry.bookmarkId))[0];
        if (!node || node.unmodifiable || node.url !== entry.url || node.title !== entry.title)
          continue;
        if (node.parentId === entry.parentId) {
          entry.restored = true;
          continue;
        }
        if (node.parentId !== entry.destinationId) continue;
      }
      await suppressMovedLearningForRecovery(entry.bookmarkId);
      const missingBefore = entry.destinationId
        ? entries.filter(
            (other) =>
              !other.restored && other.parentId === entry.parentId && other.index < entry.index,
          ).length
        : 0;
      await chrome.bookmarks.move(entry.bookmarkId, {
        parentId: entry.parentId,
        index: Math.max(0, entry.index - missingBefore),
      });
      back.push(entry);
      entry.restored = true;
    } catch {
      // The folder it came from is gone, so the link stays — and so does what
      // it taught, since that is where the link still is.
    }
  }

  if (entries.some((entry) => !entry.restored)) {
    const remaining = { ...undo, entries };
    if (!(await saveTidyUndo(remaining))) throw new Error("Could not save bookmark recovery");
    return { restored: back.length, remaining };
  }
  const learning = entries.flatMap((entry) => entry.learning ?? []);
  if (learning.length > 0) {
    await undoFilingLearning(learning);
    return { restored: back.length, remaining: { ...undo, entries: [] } };
  }

  const folderOf = new Map<RuleRestore, string>();
  const restores = back.flatMap((entry) =>
    entry.keys.map(({ scope, key }, i) => {
      const restore: RuleRestore = { scope, key, row: entry.before[i] ?? null };
      folderOf.set(restore, entry.folderName);
      return restore;
    }),
  );
  await restoreFilingRules(
    restores,
    (current, restore) =>
      current !== null &&
      current.taught &&
      current.lastUsed === undo.at &&
      namesFolder(current.folderName, folderOf.get(restore) ?? "") &&
      JSON.stringify(current) !== JSON.stringify(restore.row),
  );
  return { restored: back.length, remaining: { ...undo, entries: [] } };
}
