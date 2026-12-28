import { expect, it } from "vitest";
import { searchBookmarks, type ManagerBookmark } from "./search";

it("ranks 5,000 bookmarks for a 5+ character typo well under 100ms", () => {
  const items: ManagerBookmark[] = Array.from({ length: 5000 }, (_, index) => ({
    id: String(index),
    title: index === 42 ? "JavaScript handbook" : `Field guide ${index}`,
    url: `https://example.test/item-${index}`,
    host: "example.test",
    parentId: "1",
    folderName: "Reading",
    folderPath: "Bar / Reading",
    dateAdded: index,
  }));
  searchBookmarks(items, "javascrip");
  const samples: number[] = [];
  let hits = searchBookmarks(items, "javascrip");
  for (let i = 0; i < 11; i++) {
    const started = performance.now();
    hits = searchBookmarks(items, "javascrip");
    samples.push(performance.now() - started);
  }
  samples.sort((a, b) => a - b);
  expect(hits.some((row) => row.bm.id === "42")).toBe(true);
  expect(samples[5]).toBeLessThan(100);
});
