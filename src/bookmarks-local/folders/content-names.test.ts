import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { analyzeLibrary, initiallySkipped, selectNames, selectedDrafts } from "./analysis";
import { editsFor } from "./drafts";
import { planFolders } from "./refactor-plan";

type Node = chrome.bookmarks.BookmarkTreeNode;
const folder = (id: string, title: string, ...children: Node[]): Node => ({
  id,
  title,
  syncing: false,
  children: children.map((child) => ({ ...child, parentId: id })),
});
const page = (id: string, title: string, url = "https://learn.test/" + id): Node => ({
  id,
  title,
  url,
  syncing: false,
});
function library(...nodes: Node[]) {
  return {
    ...projectTree([folder("0", "", folder("bar", "Bookmarks bar", ...nodes))]),
    contexts: new Map<string, string>(),
  };
}
const design = () => [
  page("a", "System Design for queues"),
  page("b", "System architecture for search"),
  page("c", "System Design at scale"),
];
const frontEnd = () => [
  folder("r", "React", page("ra", "React state"), page("rb", "React lifecycle")),
  folder("v", "Vue", page("va", "Vue watch"), page("vb", "Vue props")),
];

it("offers a real rename for a broad existing label even when local keywords already match", async () => {
  const data = library(folder("d", "Developer", ...design()));
  data.contexts.set("d", "System Design, learn.test");
  const rows = await analyzeLibrary(data, "en");
  expect(rows).toContainEqual(
    expect.objectContaining({ id: "d", name: "System Design", pages: 3, support: 3 }),
  );
  expect(initiallySkipped(rows).has("d:name")).toBe(true);
  const { edits } = editsFor(data.folders, data.contexts, selectedDrafts(data, rows, new Set()));
  expect(edits).toEqual([{ id: "d", parentId: "bar", name: "System Design" }]);
});
it("computes a shared parent from the whole subtree and previews every resulting path", async () => {
  const data = library(folder("l", "Learn", ...frontEnd()));
  const rows = await analyzeLibrary(data, "en");
  expect(rows.find((r) => r.id === "l")).toMatchObject({
    branch: true,
    name: "Front End",
    pages: 4,
    support: 4,
    subject: "Front End",
  });
  const { edits } = editsFor(data.folders, data.contexts, selectedDrafts(data, rows, new Set()));
  const plan = planFolders(data.folders, edits);
  expect(plan.changes.map((r) => r.after)).toEqual([
    "Bookmarks bar / Front End",
    "Bookmarks bar / Front End / React",
    "Bookmarks bar / Front End / Vue",
  ]);
});
it("recognizes sibling software topics across branches without merging a tracking copy", async () => {
  const data = library(
    folder(
      "root",
      "New folder",
      folder("x", "System Design", page("p", "System Design 101")),
      folder(
        "y",
        "Design Patterns",
        page("q", "Decorator Design Pattern"),
        page("r", "Decorator Design Pattern", "https://learn.test/q?utm_source=test"),
      ),
    ),
  );
  const rows = await analyzeLibrary(data, "en");
  expect(rows.find((r) => r.id === "root")).toMatchObject({
    name: "Software design",
    pages: 2,
    support: 2,
  });
});
it("keeps a specific name unless a different known subject consistently contradicts it", async () => {
  const rows = await analyzeLibrary(library(folder("id", "Python", ...design())), "en");
  expect(rows.find((r) => r.id === "id")?.name).toBe("System Design");
  expect(initiallySkipped(rows).has("id:name")).toBe(true);
  for (const old of ["Orchid launch", "Project3", "Personal", "Git & GitHub"]) {
    const named = await analyzeLibrary(library(folder("id", old, ...design())), "en");
    expect(named.find((r) => r.id === "id")?.name).toBeUndefined();
  }
});
it("refuses unsupported, protected, colliding or poorly represented branch names", async () => {
  const [first, second] = frontEnd() as [Node, Node];
  for (const data of [
    library(folder("l", "Learn", first, folder("x", "Empty"))),
    library(folder("l", "Learn", first, { ...second, unmodifiable: "managed" })),
    library(folder("l", "Learn", first, { ...second, syncing: true })),
    library(
      folder("l", "Learn", first, folder("other", "Finance", page("loan", "Mortgage loans"))),
    ),
    library(
      folder(
        "l",
        "Learn",
        first,
        folder("private", "Other", page("p", "Vue", "http://localhost/x")),
      ),
    ),
    library(folder("l", "Learn", first, second), folder("same", "front end")),
    library(
      folder(
        "l",
        "Learn",
        folder("x", "One", page("1", "React")),
        folder("y", "Two", page("2", "React", "https://learn.test/1?utm_source=other")),
      ),
    ),
  ]) {
    const rows = await analyzeLibrary(data, "en");
    expect(rows.find((r) => r.id === "l")?.name).toBeUndefined();
  }
});

it("prefers the child rename when a broader suggestion would repeat it", async () => {
  const data = library(
    folder(
      "l",
      "Learn",
      folder("a", "New folder", ...design()),
      folder("b", "Detailed guides", page("k", "System Design article")),
    ),
  );
  const rows = await analyzeLibrary(data, "en");
  expect(rows.find((r) => r.id === "a")?.name).toBe("System Design");
  expect(rows.find((r) => r.id === "l")?.name).toBeUndefined();
});

it("selecting names preserves skipped moves, dependent short labels and independent keyword choices", () => {
  const skipped = new Set(["d:name", "d:context", "v:name", "v:parentId"]);
  const updated = selectNames(
    [
      { id: "d", pages: 3, name: "System Design", context: "scaling" },
      { id: "v", pages: 4, name: "Form Validation", parentId: "react", requiresMove: true },
    ],
    skipped,
  );
  expect(updated).toEqual(new Set(["d:context", "v:name", "v:parentId"]));
  expect(skipped.has("d:name")).toBe(true);
});

it("considers the direct pages and every child in a branch independent of traversal order", async () => {
  const data = library(
    folder(
      "outer",
      "Saved",
      page("r", "React hooks"),
      folder("inner", "Examples", page("v", "Vue props")),
    ),
  );
  data.folders.reverse();
  const rows = await analyzeLibrary(data, "en");
  expect(rows.find((r) => r.id === "outer")).toMatchObject({
    name: "Front End",
    support: 2,
    pages: 2,
  });
});
