import { expect, it } from "vitest";
import { searchBookmarks } from "./search";
import { evaluateSearch, SEARCH_LIBRARY } from "./search-eval";

it("ranks the search benchmark and stays interactive", () => {
  const report = evaluateSearch();
  expect(SEARCH_LIBRARY.length).toBeGreaterThan(250);
  expect(report.cases).toBeGreaterThanOrEqual(26);
  expect(report.top1).toBeGreaterThan(0.8);
  expect(report.mrr).toBeGreaterThan(0.85);
  expect(report.medianMs).toBeLessThan(50);
});

it("keeps a title match above a newer note-only match", () => {
  const hits = searchBookmarks(SEARCH_LIBRARY, "laptop guide").map((row) => row.bm.id);
  expect(hits[0]).toBe("laptop");
});
