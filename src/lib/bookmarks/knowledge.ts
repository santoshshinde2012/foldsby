import { BOOKMARK_DATA_KEYS } from "./data-keys";
import { getManagerData } from "./manager";
import type { ManagerBookmark } from "./search";

export const BOOKMARK_NOTE_MAX_CHARS = 1200;

export const BOOKMARK_KNOWLEDGE_MAX_SOURCES = 200;

const MAX_BOOKMARK_ID_CHARS = 256;

const MAX_BOOKMARK_URL_CHARS = 2048;

export interface BookmarkKnowledgeRecord {
  bookmarkId: string;
  /** URL when the user selected this bookmark. A changed URL invalidates it. */
  url: string;
  /** Empty means the link is selected without a personal note. */
  note: string;
  /** Restored notes without a currently approved live link stay in review,
   * even if a browser later reuses an ID or restores the old URL. */
  paused?: true;
}

export interface BookmarkKnowledgeReviewItem extends BookmarkKnowledgeRecord {
  status: "live" | "changed" | "deleted";
  /** Current Chrome metadata is present for live and changed bookmarks only. */
  currentUrl?: string;
  title?: string;
  folderPath?: string;
}

export class BookmarkKnowledgeError extends Error {
  constructor(
    public readonly code: "invalid" | "stale" | "limit" | "storage",
    message: string,
  ) {
    super(message);
    this.name = "BookmarkKnowledgeError";
  }
}

export function bookmarkDisplayTitle(
  bookmark: Pick<ManagerBookmark, "title" | "host" | "url">,
): string {
  return bookmark.title.trim() || bookmark.host || bookmark.url;
}

export function isWebUrl(url: unknown): url is string {
  if (typeof url !== "string" || !url || url.length > MAX_BOOKMARK_URL_CHARS) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is BookmarkKnowledgeRecord {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.bookmarkId === "string" &&
    row.bookmarkId.length > 0 &&
    row.bookmarkId.length <= MAX_BOOKMARK_ID_CHARS &&
    isWebUrl(row.url) &&
    typeof row.note === "string" &&
    row.note.length <= BOOKMARK_NOTE_MAX_CHARS &&
    (row.paused === undefined || row.paused === true)
  );
}

/** Treat a corrupt store as an error rather than an empty or partial selection.
 * Otherwise a failed read could make the manager claim all sources are off and
 * a later edit could overwrite notes the user already wrote. */
function parseRecords(raw: unknown): BookmarkKnowledgeRecord[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > BOOKMARK_KNOWLEDGE_MAX_SOURCES) {
    throw new BookmarkKnowledgeError("storage", "Invalid bookmark reference store");
  }
  const records: BookmarkKnowledgeRecord[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    if (!isRecord(value) || seen.has(value.bookmarkId)) {
      throw new BookmarkKnowledgeError("storage", "Invalid bookmark reference store");
    }
    records.push({
      bookmarkId: value.bookmarkId,
      url: value.url,
      note: value.note,
      ...(value.paused ? { paused: true as const } : {}),
    });
    seen.add(value.bookmarkId);
  }
  return records;
}

/** A failed read is an error, never an empty store to write over. */
async function readStoredRecords(): Promise<BookmarkKnowledgeRecord[]> {
  try {
    const stored = await chrome.storage.local.get(BOOKMARK_DATA_KEYS.knowledge);
    return parseRecords(stored[BOOKMARK_DATA_KEYS.knowledge]);
  } catch {
    throw new BookmarkKnowledgeError("storage", "Could not read bookmark references");
  }
}

export async function getBookmarkKnowledgeReview(
  // When a manager already has a snapshot, join notes to exactly those URLs.
  // Writes always re-read the native tree under the knowledge lock.
  snapshot?: readonly ManagerBookmark[],
): Promise<BookmarkKnowledgeReviewItem[]> {
  const [records, bookmarks] = await Promise.all([
    readStoredRecords(),
    snapshot ?? getManagerData().then((data) => data.bookmarks),
  ]);
  const liveById = new Map(bookmarks.map((bookmark) => [bookmark.id, bookmark]));
  return records.map((record) => {
    const bookmark = liveById.get(record.bookmarkId);
    return {
      ...record,
      status: !bookmark
        ? "deleted"
        : !record.paused && bookmark.url === record.url
          ? "live"
          : "changed",
      ...(bookmark
        ? {
            currentUrl: bookmark.url,
            title: bookmarkDisplayTitle(bookmark),
            folderPath: bookmark.folderPath,
          }
        : {}),
    };
  });
}

// chrome.storage.local has no compare-and-swap. A Web Lock coordinates separate
// manager tabs and the extension worker on their shared origin; the promise
// chain also orders writes when Web Locks are unavailable. Every mutation
// re-reads the store while holding that lock.
const WRITE_LOCK = "foldsby-bookmark-knowledge";

let writeChain: Promise<unknown> = Promise.resolve();

function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const locked = (): Promise<T> => {
    const locks = globalThis.navigator?.locks;
    return locks ? locks.request(WRITE_LOCK, fn) : fn();
  };
  const run = writeChain.then(locked, locked);
  writeChain = run.catch(() => undefined);
  return run;
}

/** `null` removes a selection; an empty string selects the link without a note.
 * Never evict another selection to make space: the user must choose what stays. */
export async function setBookmarkKnowledge(
  bookmarkId: string,
  url: string,
  note: string | null,
  /** `null` expects no selection; a string expects that exact saved note. */
  expectedNote?: string | null,
): Promise<void> {
  if (
    typeof bookmarkId !== "string" ||
    !bookmarkId ||
    bookmarkId.length > MAX_BOOKMARK_ID_CHARS ||
    (note !== null && (typeof note !== "string" || note.length > BOOKMARK_NOTE_MAX_CHARS)) ||
    (note !== null && !isWebUrl(url)) ||
    (expectedNote !== undefined &&
      expectedNote !== null &&
      (typeof expectedNote !== "string" || expectedNote.length > BOOKMARK_NOTE_MAX_CHARS))
  ) {
    throw new BookmarkKnowledgeError("invalid", "Invalid bookmark reference");
  }

  await serialize(async () => {
    const records = await readStoredRecords();
    const saved = records.find((record) => record.bookmarkId === bookmarkId);
    if (
      (expectedNote === null && saved) ||
      (expectedNote !== undefined &&
        expectedNote !== null &&
        (!saved || saved.url !== url || saved.note !== expectedNote))
    ) {
      throw new BookmarkKnowledgeError("stale", "Saved bookmark note changed");
    }
    if (note === null) {
      // An old editor must not remove a newer selection of the same Chrome ID.
      const next = records.filter(
        (record) => record.bookmarkId !== bookmarkId || record.url !== url,
      );
      if (next.length !== records.length)
        await chrome.storage.local.set({ [BOOKMARK_DATA_KEYS.knowledge]: next });
      return;
    }

    const data = await getManagerData();
    const bookmark = data.bookmarks.find((item) => item.id === bookmarkId);
    if (!bookmark || bookmark.url !== url) {
      throw new BookmarkKnowledgeError("stale", "Bookmark changed since it was selected");
    }

    const next = [...records];
    const index = next.findIndex((record) => record.bookmarkId === bookmarkId);
    const record = { bookmarkId, url, note };
    if (index < 0) {
      if (next.length >= BOOKMARK_KNOWLEDGE_MAX_SOURCES) {
        throw new BookmarkKnowledgeError("limit", "Bookmark reference limit reached");
      }
      next.push(record);
    } else {
      if (next[index]?.url !== url) {
        throw new BookmarkKnowledgeError("stale", "Review the changed bookmark URL first");
      }
      next[index] = record;
    }
    await chrome.storage.local.set({ [BOOKMARK_DATA_KEYS.knowledge]: next });
  });
}

/** Explicitly attach a saved note to a bookmark's changed destination. The
 * old and new URLs are both checked again under the write lock so a dialog
 * opened before another edit cannot approve an unintended page. */
export async function reapproveBookmarkKnowledge(
  bookmarkId: string,
  previousUrl: string,
  currentUrl: string,
  note: string,
  expectedNote: string,
): Promise<void> {
  if (
    typeof bookmarkId !== "string" ||
    !bookmarkId ||
    bookmarkId.length > MAX_BOOKMARK_ID_CHARS ||
    !isWebUrl(previousUrl) ||
    !isWebUrl(currentUrl) ||
    typeof note !== "string" ||
    note.length > BOOKMARK_NOTE_MAX_CHARS ||
    typeof expectedNote !== "string" ||
    expectedNote.length > BOOKMARK_NOTE_MAX_CHARS
  ) {
    throw new BookmarkKnowledgeError("invalid", "Invalid bookmark reference");
  }
  await serialize(async () => {
    const records = await readStoredRecords();
    const index = records.findIndex((record) => record.bookmarkId === bookmarkId);
    if (index < 0 || records[index]?.url !== previousUrl || records[index]?.note !== expectedNote) {
      throw new BookmarkKnowledgeError("stale", "Saved bookmark note changed");
    }
    const data = await getManagerData();
    if (data.bookmarks.find((bookmark) => bookmark.id === bookmarkId)?.url !== currentUrl) {
      throw new BookmarkKnowledgeError("stale", "Bookmark URL changed again");
    }
    const next = [...records];
    next[index] = { bookmarkId, url: currentUrl, note };
    await chrome.storage.local.set({ [BOOKMARK_DATA_KEYS.knowledge]: next });
  });
}
