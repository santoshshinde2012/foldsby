import { canonicalBookmarkUrl } from "../../lib/bookmarks/dupes";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { deriveBookmarkContext, tokenize } from "../../shared/bookmarks";
import { eligibleSaveUrl, suggestionTitle } from "./eligibility";

const FIELD_CHARS = 512;
const HOST_NOISE = new Set([
  "www",
  "com",
  "org",
  "net",
  "edu",
  "gov",
  "io",
  "dev",
  "app",
  "test",
  "example",
  "http",
  "https",
]);

export interface PageContext {
  id: string;
  key: string;
  title: string;
  host: string;
  path: string;
  terms: string[];
  titleTerms: string[];
  hostTerms: string[];
  pathTerms: string[];
  tagTerms: string[];
  noteTerms: string[];
  metaTerms: string[];
  dateAdded: number;
}

export function pathOf(url: string): string {
  try {
    const parsed = new URL(url);
    return decodeURIComponent(parsed.pathname.slice(0, FIELD_CHARS))
      .replace(/^\/[a-z]{2}(?:-[a-z]{2})?\//i, "/")
      .replace(/\.[a-z]{1,5}$/i, "");
  } catch {
    return "";
  }
}

function termsOf(value: string | undefined): string[] {
  return value ? tokenize(value.slice(0, FIELD_CHARS)) : [];
}

/** Local, deterministic page context. Query strings and fragments stay out. */
export function pageContext(bookmark: ManagerBookmark): PageContext | null {
  if (!eligibleSaveUrl(bookmark.url)) return null;
  const title = suggestionTitle(bookmark.title);
  const derived = deriveBookmarkContext(title, bookmark.url);
  const path = pathOf(bookmark.url);
  const titleTerms = termsOf(title);
  const hostTerms = termsOf(derived.host).filter((term) => !HOST_NOISE.has(term));
  const pathTerms = termsOf(path);
  const tagTerms = termsOf(bookmark.tags?.join(" "));
  const noteTerms = termsOf(bookmark.note);
  const metaTerms = termsOf(bookmark.pageMeta);
  const terms = [
    ...new Set([
      ...titleTerms,
      ...hostTerms,
      ...pathTerms,
      ...tagTerms,
      ...noteTerms,
      ...metaTerms,
    ]),
  ];
  return {
    id: bookmark.id,
    key: canonicalBookmarkUrl(bookmark.url),
    title,
    host: derived.host,
    path,
    terms,
    titleTerms,
    hostTerms,
    pathTerms,
    tagTerms,
    noteTerms,
    metaTerms,
    dateAdded: bookmark.dateAdded,
  };
}

export function pathPrefix(path: string): string {
  const parts = path.split("/").filter(Boolean);
  return parts.slice(0, 2).join("/");
}

// Identical route names on different sites are not evidence of a shared subject.
export function routeKey(host: string, prefix: string) {
  return host + "/" + prefix;
}
