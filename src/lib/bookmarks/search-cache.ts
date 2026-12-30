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
  /** Frequencies for direct evidence, excluding inherited and publisher-supplied text. */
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

function tokenizeFields(
  fields: readonly string[],
  supplemental: readonly string[],
): {
  tokens: string[];
  tf: Map<string, number>;
  length: number;
} {
  const raw = fields.join(" ").match(WORD) ?? [];
  // Descriptions and inherited keywords can find a page, but repetition
  // must not outrank a direct match or dilute its length normalization.
  const tokens = new Set(raw);
  for (const field of supplemental) for (const token of field.match(WORD) ?? []) tokens.add(token);
  const tf = new Map<string, number>();
  for (const token of raw) {
    const key = stemSearchToken(token.toLowerCase());
    tf.set(key, (tf.get(key) ?? 0) + 1);
  }
  return { tokens: [...tokens], tf, length: raw.length };
}

// Match the query's NFC representation without removing accents.
function searchableText(value = ""): string {
  return value.toLowerCase().normalize("NFC");
}

export function cacheBookmark(bookmark: ManagerBookmark): CachedBookmark {
  const title = searchableText(bookmark.title);
  const host = bookmark.host;
  const folder = searchableText(bookmark.folderPath);
  const url = searchableText(bookmark.url);
  const note = searchableText(bookmark.note);
  const context = searchableText(bookmark.folderContext);
  const tags = searchableText(bookmark.tags?.join(" "));
  const pageMeta = searchableText(bookmark.pageMeta);
  const indexed = tokenizeFields([title, host, folder, url, note, tags], [context, pageMeta]);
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
  private current: readonly CachedBookmark[] | null = null;
  private stats: LibrarySearchStats | null = null;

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
    // The array is fresh on each query. Frequencies depend only on the
    // indexed fields, invalidated above when rows change or leave scope.
    this.current = cached;
    return cached;
  }

  vocabulary(rows: readonly CachedBookmark[]): Set<string> {
    if (this.words && this.current === rows) return this.words;
    const words = new Set<string>();
    for (const row of rows) for (const token of row.tokens) words.add(token);
    if (this.current === rows) this.words = words;
    return words;
  }

  libraryStats(rows: readonly CachedBookmark[]): LibrarySearchStats {
    if (this.stats && this.current === rows) return this.stats;
    const df = new Map<string, number>();
    let lengthSum = 0;
    for (const row of rows) {
      lengthSum += row.length || 1;
      for (const token of row.tf.keys()) df.set(token, (df.get(token) ?? 0) + 1);
    }
    const stats = {
      df,
      averageLength: rows.length ? lengthSum / rows.length : 1,
      corpus: rows.length,
    };
    if (this.current === rows) this.stats = stats;
    return stats;
  }
}

export const bookmarkSearchCache = new BookmarkSearchCache();
