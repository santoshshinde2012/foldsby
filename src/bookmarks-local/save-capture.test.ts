import { expect, it } from "vitest";
import { isWebUrl } from "../lib/bookmarks/knowledge";
import { normalizeTags } from "../lib/bookmarks/tags";

it("accepts a save-time note URL and normalized tags", () => {
  expect(isWebUrl("https://example.test/saved")).toBe(true);
  expect(normalizeTags([" Research ", "research", "Trip"])).toEqual(["Research", "Trip"]);
});
