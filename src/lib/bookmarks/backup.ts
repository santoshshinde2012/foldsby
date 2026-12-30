import { z } from "zod";
import { BOOKMARK_LIMITS, FilingRuleSchema } from "@/shared";
import { readContexts } from "./folder-context";
import { MAX_CONTEXT_CHARS } from "./folder-limits";
import { getFilingRulesForRecovery } from "./db";
import {
  BOOKMARK_KNOWLEDGE_MAX_SOURCES,
  BOOKMARK_NOTE_MAX_CHARS,
  getBookmarkKnowledgeReview,
  isWebUrl,
} from "./knowledge";
import { getManagerData } from "./manager";
import {
  PAGE_METADATA_MAX_SOURCES,
  PageMetadataRecordSchema,
  readPageMetadata,
} from "./page-metadata";
import {
  BOOKMARK_TAGS_MAX_SOURCES,
  BookmarkTagRecordSchema,
  normalizeTags,
  readBookmarkTags,
} from "./tags";
import { replaceCollections } from "./private-collections";
import { TopicCatalogSchema } from "./topic-catalog";
import { readTopics } from "./topic-store";
import { withBookmarkOperation } from "./operation-lock";
import { BackupMatchError, BookmarkRemapper, indexLiveLibrary } from "./backup-remap";

const id = z.string().min(1).max(256).regex(/^\S+$/u);
const webUrl = z.string().refine(isWebUrl);
const NoteSchema = z
  .object({
    bookmarkId: id,
    url: webUrl,
    note: z.string().max(BOOKMARK_NOTE_MAX_CHARS),
    paused: z.literal(true).optional(),
  })
  .strict();

const ContextSchema = z
  .object({
    folderId: id,
    context: z.string().trim().min(1).max(MAX_CONTEXT_CHARS),
    folderPath: z.string().max(4096).regex(/\S/u).optional(),
  })
  .strict();

// A bulk tag can belong to a non-web Chrome bookmark. Notes and captured
// metadata, in contrast, are only supported for HTTP(S) pages.
const TagSchema = BookmarkTagRecordSchema.extend({
  bookmarkId: id,
  url: z.url().max(2048),
}).transform((row) => ({ ...row, tags: normalizeTags(row.tags) }));
const MetadataSchema = PageMetadataRecordSchema.extend({ bookmarkId: id, url: webUrl });

function unique(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

function distinctBookmarks(rows: readonly { bookmarkId: string }[]): boolean {
  return unique(rows.map((row) => row.bookmarkId));
}

export const BackupSchema = z
  .object({
    version: z.literal(1),
    exportedAt: z.number().int().nonnegative(),
    notes: NoteSchema.array().max(BOOKMARK_KNOWLEDGE_MAX_SOURCES).refine(distinctBookmarks),
    contexts: ContextSchema.array()
      .max(50_000)
      .refine((rows) => unique(rows.map((row) => row.folderId))),
    rules: FilingRuleSchema.refine((rule) => !!rule.key.trim() && !!rule.folderName.trim())
      .array()
      .max(BOOKMARK_LIMITS.MAX_FILING_RULES)
      .refine((rows) => unique(rows.map((row) => row.scope + "\0" + row.key))),
    tags: TagSchema.array().max(BOOKMARK_TAGS_MAX_SOURCES).refine(distinctBookmarks),
    metadata: MetadataSchema.array().max(PAGE_METADATA_MAX_SOURCES).refine(distinctBookmarks),
    // Older v1 files have no topic catalog. An explicit [] restores an empty catalog.
    topics: TopicCatalogSchema.optional(),
  })
  .strict();

export type BookmarkBackup = z.infer<typeof BackupSchema>;

export const LAST_BACKUP_KEY = "bookmarks.lastBackupAt";
export const BACKUP_MAX_BYTES = 25_000_000;

export async function exportBackup(now = Date.now()): Promise<BookmarkBackup> {
  const data = await getManagerData();
  const [notes, contexts, rules, tags, metadata, topics] = await Promise.all([
    getBookmarkKnowledgeReview(data.bookmarks),
    readContexts(data.folders),
    getFilingRulesForRecovery(),
    readBookmarkTags(),
    readPageMetadata(),
    readTopics(),
  ]);
  const pathById = new Map(data.folders.map((folder) => [folder.id, folder.path]));
  return BackupSchema.parse({
    version: 1,
    exportedAt: now,
    notes: notes.map(({ bookmarkId, url, note, status }) => ({
      bookmarkId,
      url,
      note,
      ...(status === "live" ? {} : { paused: true as const }),
    })),
    contexts: [...contexts].map(([folderId, context]) => ({
      folderId,
      context,
      ...(pathById.get(folderId) ? { folderPath: pathById.get(folderId) } : {}),
    })),
    rules,
    tags,
    metadata,
    topics,
  });
}

export function parseBackup(raw: unknown): BookmarkBackup {
  return BackupSchema.parse(raw);
}

async function resolveBackup(backup: BookmarkBackup): Promise<BookmarkBackup> {
  const data = await getManagerData();
  const remapper = new BookmarkRemapper(indexLiveLibrary(data.bookmarks, data.folders));
  return parseBackup(remapper.remap(backup));
}

export async function previewBackup(raw: unknown) {
  const backup = parseBackup(raw);
  return { backup, resolved: await resolveBackup(backup) };
}

// If Chrome's tree changed after the file was selected, require fresh
// approval whenever the same records would reach different destinations.
function sameTargets(before: BookmarkBackup, after: BookmarkBackup): boolean {
  return (
    before.contexts.every(
      (row, i) =>
        row.folderId === after.contexts[i]?.folderId &&
        row.folderPath === after.contexts[i]?.folderPath,
    ) &&
    (["notes", "tags", "metadata"] as const).every((key) =>
      before[key].every(
        (row, i) => row.bookmarkId === after[key][i]?.bookmarkId && row.url === after[key][i]?.url,
      ),
    ) &&
    before.notes.every((row, i) => row.paused === after.notes[i]?.paused) &&
    JSON.stringify(before.topics) === JSON.stringify(after.topics)
  );
}

export async function importBackup(
  raw: unknown,
  reviewed?: BookmarkBackup,
): Promise<BookmarkBackup> {
  const backup = parseBackup(raw);
  return withBookmarkOperation(async () => {
    const remapped = await resolveBackup(backup);
    if (reviewed && !sameTargets(reviewed, remapped))
      throw new BackupMatchError("Backup destinations changed");
    await replaceCollections({
      knowledge: remapped.notes,
      contexts: remapped.contexts.map(({ folderId, context }) => ({ folderId, context })),
      rules: remapped.rules,
      tags: remapped.tags,
      metadata: remapped.metadata,
      topics: remapped.topics,
    });
    return remapped;
  });
}

export async function recordBackupExport(now = Date.now()): Promise<void> {
  await chrome.storage.local.set({ [LAST_BACKUP_KEY]: now });
}

export async function readLastBackupAt(): Promise<number | null> {
  const value = (await chrome.storage.local.get(LAST_BACKUP_KEY))[LAST_BACKUP_KEY];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function backupFilename(now = Date.now()): string {
  return `foldsby-backup-${new Date(now).toISOString().slice(0, 10)}.json`;
}
