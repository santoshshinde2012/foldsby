import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { analyzeLibrary, initiallySkipped, selectedDrafts } from "./analysis";
import { editsFor } from "./drafts";
import { mixedGroups, planMixedGroups, validateMixedOperations } from "./mixed-groups";
import { reviewFolders } from "./refactor-plan";

type Node = chrome.bookmarks.BookmarkTreeNode;
const folder = (id: string, title: string, ...children: Node[]): Node => ({
  id,
  title,
  syncing: false,
  children: children.map((child) => ({ ...child, parentId: id })),
});
const page = (id: string, title: string, url = "https://example.test/" + id): Node => ({
  id,
  title,
  url,
  syncing: false,
});
const library = (...nodes: Node[]) => ({
  ...projectTree([folder("0", "", folder("r", "Other bookmarks", ...nodes))]),
  contexts: new Map<string, string>(),
});
const cluster = (topic: string, n = 3) =>
  folder(
    topic,
    topic,
    ...Array.from({ length: n }, (_, i) => page(topic + i, topic + " tutorial " + i)),
  );
const learn = (...more: Node[]) =>
  folder(
    "l",
    "Learn",
    cluster("JavaScript"),
    cluster("Python"),
    cluster("CSS"),
    folder("e", "Drafts"),
    ...more,
  );
const dev = () =>
  folder(
    "d",
    "Developer",
    page("a", "Object Debugger for Developers", "https://developers.social.test/debug"),
    page("b", "API Playground", "https://developer.video.test/api"),
    page("c", "SDK documentation", "https://docs.tools.test/sdk"),
    page("d1", "Project API developer", "https://api.sample.test"),
    page("f", "group/tool: issue tracker", "https://github.com/group/tool"),
    page("g", "demo/project - storage", "https://gitlab.com/demo/project"),
    page("h", "Mixed interests"),
    page("i", "Watch later"),
    page("private", "Diagnostics", "chrome://inspect"),
  );
it("recognizes a broad subject across distinct branches despite a vacant child and retains every path", async () => {
  const data = library(learn());
  const rows = await analyzeLibrary(data, "en");
  expect(rows.find((r) => r.id === "l")).toMatchObject({
    name: "Software engineering",
    pages: 9,
    support: 9,
    confirmName: true,
  });
  expect(initiallySkipped(rows).has("l:name")).toBe(true);
  const { edits } = editsFor(data.folders, data.contexts, selectedDrafts(data, rows, new Set()));
  expect(reviewFolders(data.folders, edits).changes).toContainEqual({
    id: "e",
    before: "Other bookmarks / Learn / Drafts",
    after: "Other bookmarks / Software engineering / Drafts",
  });
});
it("pairs well-supported subjects in a broad folder and only groups the matching direct pages", async () => {
  const data = library(dev());
  const rows = await analyzeLibrary(data, "en");
  expect(rows.find((r) => r.id === "d")).toMatchObject({
    name: "Developer platforms & repositories",
    support: 6,
    pages: 8,
    confirmName: true,
  });
  expect(initiallySkipped(rows).has("d:name")).toBe(true);
  const groups = mixedGroups(data, []);
  expect(groups).toEqual([
    { parentId: "d", name: "Developer platforms", members: ["a", "b", "c", "d1"] },
    { parentId: "d", name: "Code repositories", members: ["f", "g"] },
  ]);
  const plan = planMixedGroups(data, [groups[1]!]);
  expect(plan.operations.map((o) => o.type)).toEqual(["create", "move", "move"]);
  expect(() => validateMixedOperations(data, plan.operations, ["Developer"])).toThrow("stale");
  expect(() => validateMixedOperations(data, plan.operations.slice(0, 2), [])).toThrow("stale");
  expect(() => planMixedGroups(data, [groups[0]!, groups[0]!])).toThrow("stale");
});
it("requires branch breadth and independent pages, skips protected branches and respects collisions", async () => {
  const huge = folder(
    "l",
    "Learn",
    cluster("JavaScript", 24),
    cluster("Tennis", 2),
    cluster("Wine", 2),
    cluster("Pottery", 2),
  );
  const shared = folder(
    "l",
    "Learn",
    ...["a", "b", "c"].map((id) =>
      folder(
        id,
        id,
        ...Array.from({ length: 4 }, (_, i) =>
          page(id + i, "Python", "https://example.test/a?utm_source=" + id + i),
        ),
      ),
    ),
  );
  for (const data of [
    library(huge),
    library(shared),
    library(learn(), folder("s", "software ENGINEERING")),
    library(learn({ ...folder("m", "Managed"), unmodifiable: "managed" })),
    library(learn({ ...folder("syn", "Sync"), syncing: true })),
    library(learn({ ...page("locked", "Python"), unmodifiable: "managed" })),
  ]) {
    expect((await analyzeLibrary(data, "en")).find((r) => r.id === "l")?.name).toBeUndefined();
  }
});
it("ignores URL secrets, private notes, conflicting titles, protected names and tracking copies", () => {
  const data = library(dev());
  const before = JSON.stringify(data);
  expect(mixedGroups(data, ["Developer"])).toEqual([]);
  expect(mixedGroups(data, ["Developer platforms"])).toHaveLength(1);
  expect(JSON.stringify(data)).toBe(before);
  data.contexts.set("d", "personal");
  expect(mixedGroups(data, [])).toEqual([]);
  const other = library(
    folder(
      "d",
      "Developer",
      page("a", "React hooks"),
      page("b", "React hooks", "https://example.test/a?utm_source=hello"),
      page("c", "JSFiddle"),
      page("d2", "JSFiddle"),
      page("z", "React and Python"),
      page("y", "Misc", "https://example.test/python?topic=React"),
    ),
  );
  for (const b of other.bookmarks) {
    b.note = "Python";
    b.tags = ["React"];
    b.pageMeta = "GitHub";
  }
  expect(mixedGroups(other, [])).toEqual([]);
});

it("keeps developer articles out of platform groups and preserves intentional hierarchical names", () => {
  const example = dev();
  example.children!.push({
    ...page("j", "JavaScript Developers on DEV", "https://dev.to/article"),
    parentId: "d",
  });
  const groups = mixedGroups(library(example), []);
  expect(groups.map((g) => g.members)).toEqual([
    ["a", "b", "c", "d1"],
    ["f", "g"],
  ]);
  for (const title of ["Git & GitHub", "Private project", "Inbox", "Reading"]) {
    expect(mixedGroups(library({ ...example, title }), [])).toEqual([]);
  }
});
it("blocks duplicate destinations and ignores private-only evidence", async () => {
  const d = dev();
  d.children!.push({ ...folder("exists", "code repositories"), parentId: "d" });
  expect(mixedGroups(library(d), []).map((g) => g.name)).toEqual(["Developer platforms"]);
  const scoped = library(learn());
  expect(
    (await analyzeLibrary(scoped, "en", undefined, ["Learn"])).find((r) => r.id === "l")?.name,
  ).toBeUndefined();
  scoped.contexts.set("JavaScript", "work");
  expect((await analyzeLibrary(scoped, "en")).find((r) => r.id === "l")?.name).toBeUndefined();
});
