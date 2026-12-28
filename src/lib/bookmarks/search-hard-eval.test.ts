import { expect, it } from "vitest";
import { evaluateSearch } from "./search-eval";
import { evaluateSearchHard, SEARCH_HARD_LIBRARY } from "./search-hard-eval";

it("scores the harder search benchmark separately from the easy fixture", () => {
  const easy = evaluateSearch(3);
  const hard = evaluateSearchHard();
  expect(SEARCH_HARD_LIBRARY.length).toBeGreaterThan(200);
  expect(hard.cases).toBeGreaterThanOrEqual(8);
  expect(easy.cases).toBeGreaterThanOrEqual(26);
  console.log(JSON.stringify({ easy, hard }, null, 2));
});
