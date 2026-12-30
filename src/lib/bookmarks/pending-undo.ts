import { BOOKMARK_LIMITS, FilingRuleSchema } from "@/shared";
import { z } from "zod";
import type { TidyUndo } from "./tidy";

const SUPPRESS_PREFIX = "bm-suppress-moved:";

/** Same window as onMoved correction learning — documented beside the store. */
export const PENDING_UNDO_TTL_MS = BOOKMARK_LIMITS.CORRECTION_WINDOW_MS;

/** How long options-driven refiles suppress the background onMoved learner
 *  (options already calls `recordCorrection` itself). */
const REFILE_SUPPRESS_MS = 2_000;

// `chrome.storage` itself can be missing (a context or test without it); every
// caller here already treats "no session store" as a quiet no-op.
const sessionArea = (): chrome.storage.StorageArea | null =>
  (chrome.storage as { session?: chrome.storage.StorageArea } | undefined)?.session ?? null;

interface Timed<T> {
  value: T;
  expiresAt: number;
}

async function putTimed<T>(key: string, value: T, ttlMs: number): Promise<boolean> {
  const area = sessionArea();
  if (!area) return false;
  try {
    await area.set({ [key]: { value, expiresAt: Date.now() + ttlMs } satisfies Timed<T> });
    return true;
  } catch {
    return false;
  }
}

const TIDY_UNDO_KEY = "bm-tidy-undo";

export function onTidyUndoChanged(refresh: () => void): () => void {
  const area = sessionArea();
  if (!area) throw new Error("Bookmark recovery storage is unavailable");
  // A journal read takes the bookmark operation lock. Unrelated session
  // writes, including folder cleanup receipts, must not schedule that read.
  const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
    if (Object.hasOwn(changes, TIDY_UNDO_KEY)) refresh();
  };
  area.onChanged.addListener(changed);
  return () => area.onChanged.removeListener(changed);
}

const FilingLearningChangeSchema = z
  .object({
    scope: FilingRuleSchema.shape.scope,
    key: z.string().min(1),
    before: FilingRuleSchema.nullable(),
    after: FilingRuleSchema.nullable(),
  })
  .strict()
  .refine(
    (change) =>
      [change.before, change.after].every(
        (row) => row === null || (row.scope === change.scope && row.key === change.key),
      ),
    "Rule recovery identity must match its row",
  );

const TidyUndoSchema = z
  .object({
    at: z.number(),
    entries: z.array(
      z
        .object({
          bookmarkId: z.string().min(1),
          parentId: z.string().min(1),
          index: z.number().int().nonnegative(),
          folderName: z.string(),
          keys: z.array(
            z.object({ scope: FilingRuleSchema.shape.scope, key: z.string().min(1) }).strict(),
          ),
          before: z.array(FilingRuleSchema.nullable()),
          destinationId: z.string().min(1).optional(),
          title: z.string().optional(),
          url: z.string().optional(),
          learning: z.array(FilingLearningChangeSchema).optional(),
          restored: z.boolean().optional(),
        })
        .strict()
        .refine(
          (entry) =>
            entry.keys.length === entry.before.length &&
            (entry.title === undefined) === (entry.url === undefined) &&
            (!entry.destinationId || (entry.title !== undefined && entry.url !== undefined)),
          "Bookmark recovery identity must be complete",
        ),
    ),
  })
  .strict();

/** Keep a tidy's Undo across a reload of Settings. Same lifetime as a filing
 *  Undo. An Apply that moved nothing clears it. */
export async function saveTidyUndo(undo: TidyUndo): Promise<boolean> {
  if (undo.entries.length === 0) {
    await clearTidyUndo();
    return false;
  }
  return putTimed(TIDY_UNDO_KEY, TidyUndoSchema.parse(undo), PENDING_UNDO_TTL_MS);
}

export async function peekTidyUndo(): Promise<TidyUndo | null> {
  const area = sessionArea();
  if (!area) throw new Error("Bookmark recovery storage is unavailable");
  const stored = await area.get(TIDY_UNDO_KEY);
  const record = stored[TIDY_UNDO_KEY] as Timed<unknown> | undefined;
  if (record === undefined) return null;
  if (typeof record.expiresAt !== "number" || !Number.isFinite(record.expiresAt))
    throw new Error("Invalid bookmark recovery expiry");
  if (Date.now() > record.expiresAt) {
    await area.remove(TIDY_UNDO_KEY);
    return null;
  }
  const undo = TidyUndoSchema.parse(record.value);
  return undo.entries.length > 0 ? undo : null;
}

export async function clearTidyUndo(): Promise<void> {
  const area = sessionArea();
  if (!area) throw new Error("Bookmark recovery storage is unavailable");
  await area.remove(TIDY_UNDO_KEY);
}

/** Recovery cannot let its own move become a fresh user correction. */
export async function suppressMovedLearningForRecovery(bookmarkId: string): Promise<void> {
  if (!bookmarkId || !(await putTimed(SUPPRESS_PREFIX + bookmarkId, true, REFILE_SUPPRESS_MS))) {
    throw new Error("Could not save bookmark move suppression");
  }
}

const MoveSuppressionSchema = z
  .object({ value: z.literal(true), expiresAt: z.number().int().nonnegative() })
  .strict();

/** Native corrections must not teach a move made by Apply or Undo. An
 * unreadable receipt cannot be interpreted as permission to learn. Leave
 * each receipt in session storage so this read cannot erase a newer one. */
export async function isMovedLearningSuppressedForRecovery(
  bookmarkId: string,
  observedAt: number,
): Promise<boolean> {
  const area = sessionArea();
  if (!area) throw new Error("Bookmark recovery storage is unavailable");
  const key = SUPPRESS_PREFIX + bookmarkId;
  const raw = (await area.get(key))[key];
  return raw !== undefined && MoveSuppressionSchema.parse(raw).expiresAt >= observedAt;
}
