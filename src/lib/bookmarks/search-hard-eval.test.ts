import { expect, it } from "vitest";
import { evaluateSearch } from "./search-eval";
import { evaluateSearchHard, SEARCH_HARD_LIBRARY } from "./search-hard-eval";

it("scores the harder search benchmark separately from the easy fixture", () => {
  const easy = evaluateSearch(3);
  const hard = evaluateSearchHard();
  expect(SEARCH_HARD_LIBRARY.length).toBeGreaterThan(200);
  expect(hard.cases).toBeGreaterThanOrEqual(8);
  expect(easy.cases).toBeGreaterThanOrEqual(26);
  expect(easy.top1).toBeGreaterThan(0.8);
  expect(hard.top1).toBeGreaterThan(0.75);
  expect(hard.mrr).toBeGreaterThan(0.875);
  expect(hard.top1).toBe(1);
});
