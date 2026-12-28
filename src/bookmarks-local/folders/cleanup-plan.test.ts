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

it("rejects self-merges and destinations outside the reviewed sibling scope", () => {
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
          syncing: false,
          children: [
            { id: "a", title: "Dogs", parentId: "1", syncing: false },
            { id: "b", title: "Cats", parentId: "1", syncing: true },
            {
              id: "c",
              title: "Pets",
              parentId: "1",
              syncing: false,
              children: [{ id: "d", title: "Dogs", parentId: "c", syncing: false }],
            },
          ],
        },
      ],
    },
  ]);
  for (const target of ["a", "b", "d"]) {
    expect(() =>
      planCleanup(data, [{ kind: "merge", source: "a", target, reason: "names" }], new Set(["a"])),
    ).toThrow("stale");
  }
});

function nested(withPage = false) {
  type Node = chrome.bookmarks.BookmarkTreeNode;
  const folder = (id: string, parentId: string, children: Node[] = []): Node => ({
    id,
    parentId,
    title: id,
    syncing: false,
    children,
  });
  const page = { id: "page", parentId: "a", title: "Page", url: "https://a.test", syncing: false };
  const children = [folder("a", "user", withPage ? [page] : []), folder("b", "user")];
  return projectTree([folder("bar", "0", [folder("user", "bar", children)])]);
}

it("rejects a stale combined removal of every nested child but still allows a safe subset", () => {
  const data = nested();
  const rows = ["a", "b"].map((source) => ({ kind: "empty", source, reason: "vacant" }) as const);
  expect(() => planCleanup(data, rows, new Set(["a", "b"]))).toThrow("stale");
  for (const id of ["a", "b"])
    expect(planCleanup(data, rows, new Set([id])).operations).toEqual([{ type: "remove", id }]);
});

it("rejects an empty row that conflicts with a merge destination in either order", () => {
  const data = nested(true);
  const rows = [
    { kind: "merge", source: "a", target: "b", reason: "names" },
    { kind: "empty", source: "b", reason: "vacant" },
  ] as const;
  for (const order of [rows, [...rows].reverse()])
    expect(() => planCleanup(data, order, new Set(["a", "b"]))).toThrow("stale");
});

it("can replace the only remaining source folder with a direct page or a new collection", () => {
  const data = nested(true);
  const selected = new Set(["a", "b"]);
  const pages = planCleanup(
    data,
    [
      { kind: "single", source: "a", target: "user", reason: "parent" },
      { kind: "empty", source: "b", reason: "vacant" },
    ],
    selected,
  );
  expect(pages.operations).toEqual([
    { type: "move", id: "page", parentId: "user" },
    { type: "remove", id: "a" },
    { type: "remove", id: "b" },
  ]);
  const grouped = planCleanup(
    data,
    [{ kind: "single", source: "a", companions: ["b"], name: "Shelf", reason: "family" }],
    selected,
  );
  expect(grouped.operations[0]).toMatchObject({ type: "create", parentId: "user" });
});
