import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { planCleanup } from "./cleanup-plan";

it("plans a merge as child moves plus empty folder removal", () => {
  const data = projectTree([
    {
      id: "0",
      title: "",
      syncing: false,
      children: [
        {
          id: "1",
          title: "Bar",
          parentId: "0",
          children: [
            {
              id: "docs",
              title: "Docs",
              parentId: "1",
              children: [
                { id: "a", title: "A", url: "https://a.test", parentId: "docs", syncing: false },
              ],
              syncing: false,
            },
            {
              id: "documentation",
              title: "Documentation",
              parentId: "1",
              children: [],
              syncing: false,
            },
          ],
          syncing: false,
        },
      ],
    },
  ]);
  const plan = planCleanup(
    data,
    [{ kind: "merge", source: "docs", target: "documentation", reason: "names" }],
    new Set(["docs"]),
  );
  expect(plan.removesEmpty).toBe(true);
  expect(plan.operations).toEqual([
    { type: "move", id: "a", parentId: "documentation" },
    { type: "remove", id: "docs" },
  ]);
});
