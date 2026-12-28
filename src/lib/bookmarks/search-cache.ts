import type { ManagerBookmark } from "./search";

export interface CachedBookmark {
  bookmark: ManagerBookmark;
  title: string;
  host: string;
  folder: string;
  url: string;
  note: string;
  context: string;
  tags: string;
  pageMeta: string;
  tokens: readonly string[];
}

const WORD = /[\p{L}\p{M}\p{N}]+/gu;

function fingerprint(bookmark: ManagerBookmark): string {
  return [
    bookmark.id,
    bookmark.title,
    bookmark.url,
    bookmark.host,
    bookmark.folderPath,
    bookmark.note ?? "",
    bookmark.folderContext ?? "",
    bookmark.tags?.join("\u0000") ?? "",
    bookmark.pageMeta ?? "",
    String(bookmark.dateAdded),
  ].join("\u0001");
}

function tokenizeFields(fields: readonly string[]): string[] {
  return [...new Set(fields.join(" ").match(WORD) ?? [])];
}

export function cacheBookmark(bookmark: ManagerBookmark): CachedBookmark {
  const title = bookmark.title.toLowerCase();
  const host = bookmark.host;
  const folder = bookmark.folderPath.toLowerCase();
  const url = bookmark.url.toLowerCase();
  const note = bookmark.note?.toLowerCase() ?? "";
  const context = bookmark.folderContext?.toLowerCase().normalize("NFC") ?? "";
  const tags = bookmark.tags?.join(" ").toLowerCase() ?? "";
  const pageMeta = bookmark.pageMeta?.toLowerCase() ?? "";
  return {
    bookmark,
    title,
    host,
    folder,
    url,
    note,
    context,
    tags,
    pageMeta,
    tokens: tokenizeFields([title, host, folder, url, note, context, tags, pageMeta]),
  };
}

/** Incremental token cache keyed by bookmark identity and searchable fields. */
export class BookmarkSearchCache {
  private readonly rows = new Map<string, { key: string; cached: CachedBookmark }>();
  private words: Set<string> | null = null;
  private wordRows: CachedBookmark[] | null = null;

  refresh(bookmarks: readonly ManagerBookmark[]): CachedBookmark[] {
    const live = new Set<string>();
    const cached: CachedBookmark[] = [];
    for (const bookmark of bookmarks) {
      live.add(bookmark.id);
      const key = fingerprint(bookmark);
      const previous = this.rows.get(bookmark.id);
      const row = previous?.key === key ? previous.cached : cacheBookmark(bookmark);
      if (previous?.key !== key) {
        this.rows.set(bookmark.id, { key, cached: row });
        this.words = null;
      }
      cached.push(row.bookmark === bookmark ? row : { ...row, bookmark });
    }
    for (const id of this.rows.keys()) {
      if (!live.has(id)) {
        this.rows.delete(id);
        this.words = null;
      }
    }
    this.wordRows = cached;
    return cached;
  }

  vocabulary(rows: readonly CachedBookmark[]): Set<string> {
    if (this.words && this.wordRows === rows) return this.words;
    const words = new Set<string>();
    for (const row of rows) for (const token of row.tokens) words.add(token);
    this.words = words;
    this.wordRows = rows as CachedBookmark[];
    return words;
  }
}

export const bookmarkSearchCache = new BookmarkSearchCache();
