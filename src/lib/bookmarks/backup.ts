import { z } from "zod";
import { FilingRuleSchema } from "@/shared";
import { BOOKMARK_DATA_KEYS } from "./data-keys";
import { readContexts } from "./folder-context";
import { getFilingRulesForRecovery } from "./db";
import { getBookmarkKnowledgeReview } from "./knowledge";
import { getManagerData } from "./manager";
import { PageMetadataRecordSchema, readPageMetadata, replacePageMetadata } from "./page-metadata";
import { BookmarkTagRecordSchema, readBookmarkTags, replaceBookmarkTags } from "./tags";
import { writeCollection } from "./private-collections";
import { MAX_CONTEXT_CHARS } from "./folder-context";

const NoteSchema = z
  .object({
    bookmarkId: z.string().min(1).max(256),
    url: z.string().min(1).max(2048),
    note: z.string().max(1200),
    paused: z.literal(true).optional(),
  })
  .strict();

const ContextSchema = z
  .object({
    folderId: z.string().min(1).max(256),
    context: z.string().trim().min(1).max(MAX_CONTEXT_CHARS),
  })
  .strict();

export const BackupSchema = z
  .object({
    version: z.literal(1),
    exportedAt: z.number().int().nonnegative(),
    notes: NoteSchema.array().max(50_000),
    contexts: ContextSchema.array().max(50_000),
    rules: FilingRuleSchema.array().max(300),
    tags: BookmarkTagRecordSchema.array().max(50_000),
    metadata: PageMetadataRecordSchema.array().max(50_000),
  })
  .strict();

export type BookmarkBackup = z.infer<typeof BackupSchema>;

export async function exportBackup(now = Date.now()): Promise<BookmarkBackup> {
  const data = await getManagerData();
  const [notes, contexts, rules, tags, metadata] = await Promise.all([
    getBookmarkKnowledgeReview(data.bookmarks),
    readContexts(data.folders),
    getFilingRulesForRecovery(),
    readBookmarkTags(),
    readPageMetadata(),
  ]);
  return BackupSchema.parse({
    version: 1,
    exportedAt: now,
    notes: notes.map(({ bookmarkId, url, note, paused }) => ({
      bookmarkId,
      url,
      note,
      ...(paused ? { paused: true as const } : {}),
    })),
    contexts: [...contexts].map(([folderId, context]) => ({ folderId, context })),
    rules,
    tags,
    metadata,
  });
}

export function parseBackup(raw: unknown): BookmarkBackup {
  return BackupSchema.parse(raw);
}

async function writeBackup(backup: BookmarkBackup): Promise<void> {
  await writeCollection(BOOKMARK_DATA_KEYS.knowledge, backup.notes);
  await writeCollection(
    BOOKMARK_DATA_KEYS.contexts,
    backup.contexts.filter((row) => row.context),
  );
  await writeCollection(BOOKMARK_DATA_KEYS.rules, backup.rules);
  await replaceBookmarkTags(backup.tags);
  await replacePageMetadata(backup.metadata);
}

export async function importBackup(raw: unknown): Promise<BookmarkBackup> {
  const backup = parseBackup(raw);
  const previous = await exportBackup();
  try {
    await writeBackup(backup);
    return backup;
  } catch (cause) {
    try {
      await writeBackup(previous);
    } catch {
      throw new Error("Backup import failed and the previous data could not be restored");
    }
    throw cause;
  }
}

export function backupFilename(now = Date.now()): string {
  return `foldsby-backup-${new Date(now).toISOString().slice(0, 10)}.json`;
}
