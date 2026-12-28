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
  /** Unique tokens, used for vocabulary and typo neighbours. */
  tokens: readonly string[];
  /** Stemmed term frequencies across searchable fields. */
  tf: ReadonlyMap<string, number>;
  length: number;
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

/** Same Latin plural fold as the query tokenizer, so BM25 keys line up. */
export function stemSearchToken(token: string): string {
  if (!/^[\p{Script=Latin}0-9]+$/u.test(token)) return token;
  return token.length > 4 && token.endsWith("s") && !token.endsWith("ss")
    ? token.slice(0, -1)
    : token;
}

function tokenizeFields(fields: readonly string[]): {
  tokens: string[];
  tf: Map<string, number>;
  length: number;
} {
  const raw = fields.join(" ").match(WORD) ?? [];
  const tokens = [...new Set(raw)];
  const tf = new Map<string, number>();
  for (const token of raw) {
    const key = stemSearchToken(token.toLowerCase());
    tf.set(key, (tf.get(key) ?? 0) + 1);
  }
  return { tokens, tf, length: raw.length };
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
  const indexed = tokenizeFields([title, host, folder, url, note, context, tags, pageMeta]);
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
    tokens: indexed.tokens,
    tf: indexed.tf,
    length: indexed.length,
  };
}

export interface LibrarySearchStats {
  df: ReadonlyMap<string, number>;
  averageLength: number;
  corpus: number;
}

/** Incremental token cache keyed by bookmark identity and searchable fields. */
export class BookmarkSearchCache {
  private readonly rows = new Map<string, { key: string; cached: CachedBookmark }>();
  private words: Set<string> | null = null;
  private wordRows: CachedBookmark[] | null = null;
  private stats: LibrarySearchStats | null = null;
  private statsRows: CachedBookmark[] | null = null;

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
        this.stats = null;
      }
      cached.push(row.bookmark === bookmark ? row : { ...row, bookmark });
    }
    for (const id of this.rows.keys()) {
      if (!live.has(id)) {
        this.rows.delete(id);
        this.words = null;
        this.stats = null;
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

  libraryStats(rows: readonly CachedBookmark[]): LibrarySearchStats {
    if (this.stats && this.statsRows === rows) return this.stats;
    const df = new Map<string, number>();
    let lengthSum = 0;
    for (const row of rows) {
      lengthSum += row.length || 1;
      for (const token of row.tf.keys()) df.set(token, (df.get(token) ?? 0) + 1);
    }
    this.stats = {
      df,
      averageLength: rows.length ? lengthSum / rows.length : 1,
      corpus: rows.length,
    };
    this.statsRows = rows as CachedBookmark[];
    return this.stats;
  }
}

export const bookmarkSearchCache = new BookmarkSearchCache();
