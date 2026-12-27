import { expect, it, vi } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { planFolders } from "./refactor-plan";
import { editsFor } from "./drafts";
import { analyzeLibrary, selectedDrafts } from "./analysis";

type Node = chrome.bookmarks.BookmarkTreeNode;
const link = (id: string, title: string, url = "https://react.dev/" + id): Node => ({
  id,
  title,
  url,
  syncing: false,
});
const folder = (id: string, title: string, children: Node[] = []): Node => ({
  id,
  title,
  children,
  syncing: false,
});
function seed(children: Node[], context = "") {
  const tree = folder("0", "", [folder("bar", "Bookmarks bar", children)]);
  function parent(node: Node) {
    node.children?.forEach((child) => {
      child.parentId = node.id;
      parent(child);
    });
  }
  parent(tree);
  const data = projectTree([tree]);
  const contexts = new Map<string, string>();
  if (context) contexts.set("x", context);
  return { ...data, contexts };
}
const react = () => [
  link("1", "React hooks for forms"),
  link("2", "React hooks for effects"),
  link("3", "React state"),
];
const sample = () =>
  seed([folder("dev", "Development"), folder("x", "New folder", react())], "work project");
it("uses distinct page evidence for a name, an existing parent and new keywords, without writing", async () => {
  const data = sample();
  const before = structuredClone(data);
  const rows = await analyzeLibrary(data, "en");
  expect(data).toEqual(before);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    id: "x",
    pages: 3,
    name: "React",
    parentId: "dev",
    subject: "React",
    support: 3,
  });
  expect(rows[0]!.context).toMatch(/^work project, /);
  expect(rows[0]!.context).toContain("hooks");
  const edits = editsFor(data.folders, data.contexts, selectedDrafts(data, rows, new Set()));
  expect(planFolders(data.folders, edits.edits).changes[0]?.after).toBe(
    "Bookmarks bar / Development / React",
  );
});
it("lets the reviewer skip individual fields without implicitly changing them", async () => {
  const data = sample(),
    rows = await analyzeLibrary(data, "en");
  const drafts = selectedDrafts(data, rows, new Set(["x:name", "x:parentId"]));
  expect(editsFor(data.folders, data.contexts, drafts).edits).toEqual([]);
  expect(drafts.get("x")?.context).toContain("hooks");
});
it("does not count tracking copies or repeated tokens on a single page as independent support", async () => {
  const data = seed([
    folder("x", "New folder", [
      link("1", "React React React"),
      link("2", "React React React", "https://react.dev/1?utm_source=email"),
    ]),
  ]);
  expect(await analyzeLibrary(data, "en")).toEqual([]);
});
it("avoids permanent folders, private hosts, managed entries and credentials", async () => {
  const invalid = [
    "file:///tmp/file",
    "https://john:pwd@react.dev/private",
    "http://127.0.0.1/tests",
    "chrome://settings/",
    "https://example.local/1",
    "javascript:void(0)",
  ];
  const data = seed([
    ...react(),
    { ...folder("managed", "New folder", react()), unmodifiable: "managed" },
    folder(
      "x",
      "Misc",
      invalid.map((url, i) => link("x" + i, "React hooks", url)),
    ),
  ]);
  expect(await analyzeLibrary(data, "en")).toEqual([]);
});
it("keeps intentional names and excludes personal notes, emails and URL secrets from suggestions", async () => {
  const data = seed([
    folder(
      "x",
      "Research for Sam",
      ["a", "b"].map((id) =>
        link(
          id,
          "React hooks admin@vault.example",
          "https://books.test/secretpath/" + id + "?token=secretquery",
        ),
      ),
    ),
  ]);
  for (const page of data.bookmarks) page.note = "sensitive";
  const rows = await analyzeLibrary(data, "en");
  expect(rows[0]?.name).toBeUndefined();
  expect(rows[0]?.context).toMatch(/hooks/);
  expect(JSON.stringify(rows)).not.toMatch(/admin|vault|sensitive|secretpath|secretquery/);
});
it("keeps useful context, does not fill up the field with duplicates or overflow 300 characters", async () => {
  const data = sample();
  data.contexts.set("x", "x".repeat(299));
  const [row] = await analyzeLibrary(data, "en");
  expect(row?.context).toBeUndefined();
  data.contexts.set("x", "Hooks, REACT.DEV, React, Front End");
  const [repeated] = await analyzeLibrary(data, "en");
  expect(repeated?.context).toBeUndefined();
});
it("only suggests non-conflicting sibling names, regardless of folder traversal order", async () => {
  const existing = folder("r", "React");
  const candidate = folder("x", "Misc", react());
  for (const order of [
    [candidate, existing],
    [existing, candidate],
  ]) {
    const data = seed(order);
    const [row] = await analyzeLibrary(data, "en");
    expect(row?.context).toBeTruthy();
    expect(row?.name).toBeUndefined();
  }
});
it("declines a topical rename when the library is split between subjects", async () => {
  const data = seed([
    folder("x", "Stuff", [
      ...react(),
      ...["a", "b", "c"].map((id) => link(id, "Python " + id, "https://python.org/" + id)),
    ]),
  ]);
  const [row] = await analyzeLibrary(data, "en");
  expect(row?.name).toBeUndefined();
});
it("finds recurring subjects beyond the library preview and supports non-Latin titles", async () => {
  const pages = Array.from({ length: 501 }, (_, i) =>
    link("n" + i, "Example", "https://localhost/" + i),
  );
  const data = seed([
    folder("x", "New folder", [
      ...pages,
      link("a", "京都 鉄道", "https://trains.test/a"),
      link("b", "京都 山", "https://walks.test/b"),
    ]),
  ]);
  const check = vi.fn(async () => {});
  const [row] = await analyzeLibrary(data, "ja", check);
  expect(check).toHaveBeenCalled();
  expect(row?.name).toBe("京都");
});
it("leaves an already organized folder alone on the next review", async () => {
  const data = sample();
  const rows = await analyzeLibrary(data, "en");
  const next = seed(
    [folder("dev", "Development", [folder("x", "React", react())])],
    rows[0]!.context,
  );
  expect(await analyzeLibrary(next, "en")).toEqual([]);
});
it("keeps an existing meaningful folder label while offering safe formatting fixes", async () => {
  const [row] = await analyzeLibrary(seed([folder("x", "my__side   projects", react())]), "en");
  expect(row?.name).toBe("My Side Projects");
});

it("finds recurring phrases outside the catalog without guessing from unrelated title words", async () => {
  const data = seed([
    folder("travel", "Travel"),
    folder("x", "New folder", [
      link("a", "Lake Como travel guide", "https://walks.test/a"),
      link("b", "Lake Como hotel tips", "https://stays.test/b"),
      link("c", "Lake Como trip planner", "https://rail.test/c"),
    ]),
  ]);
  const [row] = await analyzeLibrary(data, "en");
  expect(row).toMatchObject({
    name: "Lake Como",
    subject: "Lake Como",
    support: 3,
    parentId: "travel",
  });
  expect(row?.context).toContain("Travel");
});

it("does not concatenate equally common words that never appear together", async () => {
  const data = seed([
    folder("x", "Untitled", [
      link("a", "Painting for artists", "https://art.test/a"),
      link("b", "Artists and painting", "https://art.test/b"),
      link("c", "Painting with artists", "https://art.test/c"),
    ]),
  ]);
  const [row] = await analyzeLibrary(data, "en");
  expect(row?.name).toBeUndefined();
});

it("does not use a generic publishing platform as the subject of a folder", async () => {
  const data = seed([
    folder("x", "New folder", [
      link("a", "Embroidery shapes", "https://github.com/group/patterns"),
      link("b", "Embroidery tutorials", "https://github.com/group/loops"),
    ]),
  ]);
  const [row] = await analyzeLibrary(data, "en");
  expect(row).toMatchObject({ name: "Embroidery" });
  expect(row?.context).toContain("github.com");
});

it("scans 10,000 pages in batches, including the last folder, and can stop on close", async () => {
  const library = seed(
    Array.from({ length: 100 }, (_, i) =>
      folder(
        "section-" + i,
        "Project " + i,
        Array.from({ length: 100 }, (_, j) => link(i + "-" + j, "React hooks " + j)),
      ),
    ),
  );
  let calls = 0;
  const rows = await analyzeLibrary(library, "en", async () => {
    calls++;
  });
  expect(rows).toHaveLength(100);
  expect(rows.at(-1)).toMatchObject({ id: "section-99", pages: 100, support: 100 });
  expect(calls).toBeGreaterThan(1);
  const stop = vi.fn(async () => {
    throw new Error("Settings closed");
  });
  await expect(analyzeLibrary(library, "en", stop)).rejects.toThrow("Settings closed");
  expect(stop).toHaveBeenCalledOnce();
});
