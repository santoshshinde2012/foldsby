import { z } from "zod";
import { BOOKMARK_DATA_KEYS, COLLECTION_LOCKS } from "./data-keys";
import { getManagerData } from "./manager";
import { readCollection, writeCollection } from "./private-collections";
import { TagTextSchema } from "./tag-text";

export { BOOKMARK_TAG_MAX_CHARS } from "./tag-text";
export const BOOKMARK_TAGS_PER_BOOKMARK = 12;
export const BOOKMARK_TAGS_MAX_SOURCES = 50_000;

const MAX_BOOKMARK_ID_CHARS = 256;
const MAX_BOOKMARK_URL_CHARS = 2048;
const LOCK = COLLECTION_LOCKS.tags;

export const BookmarkTagRecordSchema = z
  .object({
    bookmarkId: z.string().min(1).max(MAX_BOOKMARK_ID_CHARS),
    url: z.string().min(1).max(MAX_BOOKMARK_URL_CHARS),
    tags: z.array(TagTextSchema).max(BOOKMARK_TAGS_PER_BOOKMARK),
  })
  .strict();

export type BookmarkTagRecord = z.infer<typeof BookmarkTagRecordSchema>;

export class BookmarkTagError extends Error {
  constructor(
    public readonly code: "invalid" | "stale" | "storage",
    message: string,
  ) {
    super(message);
    this.name = "BookmarkTagError";
  }
}

export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const raw of tags) {
    const tag = raw.normalize("NFC").trim();
    const key = tag.toLocaleLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    next.push(tag);
    if (next.length >= BOOKMARK_TAGS_PER_BOOKMARK) break;
  }
  return next;
}

function parseRecords(raw: unknown): BookmarkTagRecord[] {
  if (raw === undefined) return [];
  const rows = BookmarkTagRecordSchema.array().max(BOOKMARK_TAGS_MAX_SOURCES).parse(raw);
  if (new Set(rows.map((row) => row.bookmarkId)).size !== rows.length) {
    throw new BookmarkTagError("storage", "Duplicate bookmark tags");
  }
  return rows.map((row) => ({ ...row, tags: normalizeTags(row.tags) }));
}

async function readStored(): Promise<BookmarkTagRecord[]> {
  try {
    return await readCollection(BOOKMARK_DATA_KEYS.tags, parseRecords);
  } catch {
    throw new BookmarkTagError("storage", "Could not read bookmark tags");
  }
}

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request(LOCK, fn) : fn();
}

export async function readBookmarkTags(): Promise<BookmarkTagRecord[]> {
  return withLock(readStored);
}

/** Keep tag edits out while a reviewed change uses the current values. */
export function withBookmarkTagsLocked<T>(
  use: (records: readonly BookmarkTagRecord[]) => Promise<T>,
): Promise<T> {
  return withLock(async () => use(await readStored()));
}

export async function tagsForBookmark(bookmarkId: string, url: string): Promise<readonly string[]> {
  const records = await readBookmarkTags();
  return records.find((row) => row.bookmarkId === bookmarkId && row.url === url)?.tags ?? [];
}

export async function setBookmarkTags(
  bookmarkId: string,
  url: string,
  tags: readonly string[],
): Promise<void> {
  const nextTags = normalizeTags(tags);
  if (
    typeof bookmarkId !== "string" ||
    !bookmarkId ||
    bookmarkId.length > MAX_BOOKMARK_ID_CHARS ||
    typeof url !== "string" ||
    !url ||
    url.length > MAX_BOOKMARK_URL_CHARS
  ) {
    throw new BookmarkTagError("invalid", "Invalid bookmark tags");
  }
  try {
    BookmarkTagRecordSchema.parse({ bookmarkId, url, tags: nextTags });
  } catch {
    throw new BookmarkTagError("invalid", "Invalid bookmark tags");
  }
  await withLock(async () => {
    const records = await readStored();
    const data = await getManagerData();
    const bookmark = data.bookmarks.find((item) => item.id === bookmarkId);
    if (!bookmark || bookmark.url !== url) {
      throw new BookmarkTagError("stale", "Bookmark changed since tags were edited");
    }
    const next = records.filter((row) => row.bookmarkId !== bookmarkId);
    if (nextTags.length) next.push({ bookmarkId, url, tags: nextTags });
    if (next.length > BOOKMARK_TAGS_MAX_SOURCES) {
      throw new BookmarkTagError("invalid", "Too many tagged bookmarks");
    }
    await writeCollection(BOOKMARK_DATA_KEYS.tags, next);
  });
}
