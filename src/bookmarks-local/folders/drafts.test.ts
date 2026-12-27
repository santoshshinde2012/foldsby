import { expect, it } from "vitest";
import { normalizeName, redirectedRules } from "./drafts";
import type { ManagerFolder } from "../../lib/bookmarks/manager";

const folder = (id: string, name: string): ManagerFolder => ({
  id,
  name,
  path: name,
  parentId: "1",
  depth: 1,
  count: 0,
  totalCount: 0,
});
const travel = folder("2", "Trips");
const planning = folder("3", "Planning");
const rule = {
  scope: "host" as const,
  key: "mountains.test",
  folderName: "Trips",
  hits: 3,
  misses: 0,
  lastUsed: 500,
  taught: true,
};
it("cleans spacing and separators without silently changing acronyms", () => {
  expect(normalizeName("   API__team  notes ", "case", "en")).toBe("API Team Notes");
  expect(normalizeName("  code  review ", "spaces", "en")).toBe("code review");
  expect(normalizeName("İSTANBUL", "lower", "tr")).toBe("istanbul");
});
it("follows the original folder ID when names swap, keeping all learning evidence", () => {
  const next = redirectedRules(
    [travel, planning],
    [
      { ...travel, name: "Planning" },
      { ...planning, name: "Trips" },
    ],
    [rule],
  );
  expect(next).toEqual([
    { scope: rule.scope, key: rule.key, before: rule, after: { ...rule, folderName: "Planning" } },
  ]);
});
it("never redirects an ambiguous rule to a different folder", () => {
  const same = folder("9", "Trips");
  expect(
    redirectedRules([travel, same], [{ ...travel, name: "Plans" }], [rule])[0]?.after,
  ).toBeNull();
  expect(redirectedRules([travel], [{ ...travel, parentId: "9" }], [rule])).toEqual([]);
});
