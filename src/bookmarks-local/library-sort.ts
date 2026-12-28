import type { ManagerBookmark } from "../lib/bookmarks/search";

export type LibrarySort = "relevance" | "newest" | "oldest" | "az" | "domain";

export function sortBookmarks(
  items: readonly ManagerBookmark[],
  sort: LibrarySort,
  searching: boolean,
): ManagerBookmark[] {
  const rows = [...items];
  const mode = sort === "relevance" && !searching ? "newest" : sort;
  if (mode === "relevance") return rows;
  rows.sort((a, b) => {
    if (mode === "newest") return b.dateAdded - a.dateAdded || a.title.localeCompare(b.title);
    if (mode === "oldest") return a.dateAdded - b.dateAdded || a.title.localeCompare(b.title);
    if (mode === "az") return a.title.localeCompare(b.title) || b.dateAdded - a.dateAdded;
    return a.host.localeCompare(b.host) || a.title.localeCompare(b.title);
  });
  return rows;
}

export const SIX_MONTHS_MS = 1000 * 60 * 60 * 24 * 183;

export function isOlderThanSixMonths(dateAdded: number, now = Date.now()): boolean {
  return dateAdded > 0 && now - dateAdded > SIX_MONTHS_MS;
}
