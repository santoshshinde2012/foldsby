import { searchBookmarks } from "../../lib/bookmarks/search";
import { expect, it } from "vitest";
import { t } from "../../i18n";
import { projectTree } from "../../lib/bookmarks/manager";
import { reviewCleanup } from "./cleanup";
import { smartCollections } from "./smart-collections";
import {
  nativeCollections,
  planNativeCollections,
  validateNativeOperations,
} from "./native-collections";

type Node = chrome.bookmarks.BookmarkTreeNode;
const page = (id: string, title = "Keep", host = id + ".test"): Node => ({
  id,
  title,
  url: "https://" + host + "/item",
  syncing: false,
});
const folder = (id: string, title: string, ...children: Node[]): Node => ({
  id,
  title,
  children,
  syncing: false,
});
const photo = () => folder("a", "Links", page("x", "Aperture and shutter speed", "camera.test"));
const chart = () =>
  folder("b", "Saved", page("y", "Flowchart diagram with connectors", "charts.test"));
const extra = () => folder("c", "Resources", page("z", "Photography tutorials", "lenses.test"));
function library(bar: Node[], other: Node[] = []) {
  const root = folder(
    "0",
    "",
    { ...folder("bar", "Bookmarks bar", ...bar), folderType: "bookmarks-bar" },
    { ...folder("other", "Other bookmarks", ...other), folderType: "other" },
  );
  function visit(n: Node) {
    for (const c of n.children ?? []) {
      c.parentId = n.id;
      visit(c);
    }
  }
  visit(root);
  return { ...projectTree([root]), contexts: new Map<string, string>() };
}
async function scan(data: ReturnType<typeof library>) {
  const topics = await reviewCleanup(data, t);
  return nativeCollections(data, await smartCollections(data, topics, []), []);
}
const pair = () => library([folder("north", "North", photo(), page("keep"))], [chart()]);
it("offers an optional real parent and moves intact leaf folders, with no keyword write or deletion", async () => {
  const data = pair(),
    initial = structuredClone(data);
  const groups = await scan(data);
  expect(groups).toEqual([
    {
      name: "Visual arts",
      parentId: "other",
      crossRoot: true,
      members: [
        { id: "a", topic: "Photography" },
        { id: "b", topic: "Diagramming" },
      ],
    },
  ]);
  expect(planNativeCollections(data, []).operations).toEqual([]);
  expect(planNativeCollections(data, groups)).toEqual({
    removesEmpty: false,
    operations: [
      { type: "create", key: "native:a", title: "Visual arts", parentId: "other", native: true },
      { type: "move", id: "a", parentId: "native:a" },
      { type: "move", id: "b", parentId: "native:a" },
    ],
  });
  expect(data).toEqual(initial);
});
it("uses the deepest common folder and does not nest another copy on rescan", async () => {
  const sources = [folder("north", "North", photo(), page("keep")), chart()];
  const data = library([folder("s", "Shelf", ...sources)]);
  expect(await scan(data)).toMatchObject([
    { name: "Visual arts", parentId: "s", crossRoot: false },
  ]);
  expect(await scan(library([folder("parent", "Visual arts", photo(), chart())]))).toEqual([]);
  expect(
    await scan(
      library([folder("s", "Shelf", ...sources, folder("duplicate", " visual    ARTS "))]),
    ),
  ).toEqual([]);
  expect(await scan(library([photo(), chart()]))).toMatchObject([{ parentId: "bar" }]);
});
it("minimizes root changes and excludes stores, protected paths, name clashes and last populated children", async () => {
  expect(await scan(library([photo(), extra()], [chart()]))).toMatchObject([
    { parentId: "bar", crossRoot: true },
  ]);
  const data = pair(),
    rows = await reviewCleanup(data, t),
    groups = await smartCollections(data, rows);
  const changed = (id: string, patch: Partial<(typeof data.folders)[number]>) => ({
    ...data,
    folders: data.folders.map((f) => (f.id === id ? { ...f, ...patch } : f)),
  });
  for (const alt of [
    changed("other", { syncing: true }),
    changed("other", { folderType: "mobile" }),
    changed("north", { unmodifiable: "managed" }),
    changed("b", { name: " links " }),
    changed("a", { count: 2 }),
    changed("b", { totalCount: 2 }),
    library([folder("north", "North", photo(), folder("empty", "Vacant"))], [chart()]),
    library([folder("a", "Links", page("x", "Photography"), folder("empty", "Vacant"))], [chart()]),
    library(
      [photo()],
      [folder("b", "Saved", page("y", "Flowchart diagram", "assets.camera.test"))],
    ),
    { ...data, contexts: new Map([["north", "Keep"]]) },
    {
      ...data,
      bookmarks: data.bookmarks.map((b) =>
        b.id === "x" ? { ...b, url: "http://localhost/private" } : b,
      ),
    },
  ])
    expect(await nativeCollections(alt, groups, [])).toEqual([]);
  for (const names of [["North"], ["Visual arts"], ["Saved"]])
    expect(await nativeCollections(data, groups, names)).toEqual([]);
  await expect(
    nativeCollections(data, groups, [], async () => {
      throw new Error("cancel");
    }),
  ).rejects.toThrow("cancel");
});
it("protects a branch even if two individually safe groups together would empty it", async () => {
  const data = library(
    [folder("north", "North", photo(), folder("c", "Kitchen", page("c1", "Recipes")))],
    [chart(), folder("d", "Misc", page("d1", "Travel planning"))],
  );
  const groups = await smartCollections(data, await reviewCleanup(data, t));
  expect(groups).toHaveLength(2);
  const both = await nativeCollections(data, groups, []);
  expect(both).toHaveLength(1);
  const each = (await Promise.all(groups.map((g) => nativeCollections(data, [g], [])))).flat();
  expect(each).toHaveLength(2);
  expect(() => planNativeCollections(data, each)).toThrow("stale");
});
it("fails closed on a partial, mixed or redirected batch before any Chrome writes", async () => {
  const data = pair(),
    groups = await scan(data),
    { operations } = planNativeCollections(data, groups);
  const create = operations[0]!;
  if (create.type !== "create") throw new Error("fixture");
  for (const invalid of [
    operations.slice(0, 2),
    [...operations, { type: "remove" as const, id: "north" }],
    [{ ...create, parentId: "bar" }, ...operations.slice(1)],
    [...operations, ...operations],
    [{ ...create, title: "Custom project" }, ...operations.slice(1)],
    [create, operations[1]!, { type: "move" as const, id: "x", parentId: create.key }],
    [create, operations[1]!, { type: "move" as const, id: "b", parentId: "other" }],
  ])
    expect(() => validateNativeOperations(data, invalid, [])).toThrow("stale");
  expect(() => validateNativeOperations(data, operations, ["Visual arts"])).toThrow("stale");
  expect(() => planNativeCollections(data, [{ ...groups[0]!, crossRoot: false }])).toThrow("stale");
});

it("finds an approved physical collection by its actual ancestor names without writing search keywords", () => {
  const data = library([
    folder("p", "Visual arts", photo(), chart()),
    folder("q", "Archive / Visual arts", extra()),
    folder("r", "Other", page("ordinary", "Visual arts")),
  ]);
  expect(
    searchBookmarks(data.bookmarks, "collection:visual arts")
      .map((h) => h.bm.id)
      .sort(),
  ).toEqual(["x", "y"]);
  expect(
    searchBookmarks(data.bookmarks, "collection:Archive / Visual arts").map((h) => h.bm.id),
  ).toEqual(["z"]);
  expect(data.contexts.size).toBe(0);
});

it("does not propose a duplicate search group for a collection already present in Chrome", async () => {
  const data = library([folder("parent", "  Visual   arts ", photo(), chart())]);
  expect(await smartCollections(data, await reviewCleanup(data, t))).toEqual([]);
});
