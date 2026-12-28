import { expect, it } from "vitest";
import { BookmarkSearchCache } from "./search-cache";
import { searchBookmarks, type ManagerBookmark } from "./search";
import { withinOneEdit } from "./search-typo";

const base: ManagerBookmark = {
  id: "page",
  title: "Field guide",
  url: "https://example.test/guide",
  host: "example.test",
  parentId: "14",
  folderName: "Reading",
  folderPath: "Bar / Reading",
  dateAdded: 100,
};

it("accepts a one-edit typo for longer terms", () => {
  expect(withinOneEdit("javascript", "javascrip")).toBe(true);
  expect(searchBookmarks([{ ...base, title: "JavaScript handbook" }], "javascrip")).toHaveLength(1);
});

it("reuses cached tokens until bookmark fields change", () => {
  const cache = new BookmarkSearchCache();
  const first = cache.refresh([base]);
  const second = cache.refresh([base]);
  expect(second[0]?.tokens).toBe(first[0]?.tokens);
  const edited = cache.refresh([{ ...base, title: "Trail guide" }]);
  expect(edited[0]?.tokens).not.toBe(first[0]?.tokens);
});

it("matches tags and captured page metadata", () => {
  expect(searchBookmarks([{ ...base, tags: ["orchids"] }], "orchids")).toHaveLength(1);
  expect(searchBookmarks([{ ...base, pageMeta: "alpine flora notes" }], "flora")).toHaveLength(1);
});

it("keeps real term frequencies instead of collapsing repeats to one", () => {
  const cache = new BookmarkSearchCache();
  const [row] = cache.refresh([{ ...base, title: "react react react hooks", note: "react notes" }]);
  expect(row?.tf.get("react")).toBeGreaterThan(1);
  expect(row?.tokens.filter((token) => token === "react")).toHaveLength(1);
});

it("keeps a direct title ahead of repeated metadata and inherited context in a large library", () => {
  const items = Array.from({ length: 102 }, (_, i) => ({
    ...base,
    id: String(i),
    title: "Article " + i,
    url: "https://studio.test/article/" + i,
    host: "studio.test",
  }));
  const portal = { ...items[0]!, title: "Acme payroll portal" };
  const news = { ...items[1]!, title: "News roundup" };
  for (const match of [
    { ...news, pageMeta: "payroll payroll payroll payroll" },
    { ...news, folderContext: "payroll" },
  ]) {
    for (const note of [
      "",
      "Ask human resources to send a copy of this year’s annual summary before the deadline.",
    ]) {
      const results = searchBookmarks([{ ...portal, note }, match, ...items.slice(2)], "payroll");
      expect(results.map((row) => row.bm.id)).toEqual([portal.id, news.id]);
    }
  }
});

it("reuses library-wide frequencies between queries and invalidates them on edits and scope changes", () => {
  const cache = new BookmarkSearchCache();
  const second = { ...base, id: "two", title: "Field trip" };
  const stats = cache.libraryStats(cache.refresh([base, second]));
  expect(cache.libraryStats(cache.refresh([base, second]))).toBe(stats);
  expect(
    cache.libraryStats(cache.refresh([base, { ...second, title: "Travel" }])).df.get("field"),
  ).toBe(1);
  expect(cache.libraryStats(cache.refresh([base])).corpus).toBe(1);
});
