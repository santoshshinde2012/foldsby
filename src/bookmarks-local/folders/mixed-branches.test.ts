import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { t } from "../../i18n";
import { analyzeCleanup } from "./cleanup";
import { planCleanup } from "./cleanup-plan";

type Node = chrome.bookmarks.BookmarkTreeNode;
function folder(id: string, title: string, ...children: Node[]): Node {
  return { id, title, syncing: false, children: children.map((c) => ({ ...c, parentId: id })) };
}
function section(id: string, title: string, topic: string, count = 2, site = id + ".test") {
  return folder(
    id,
    title,
    ...Array.from({ length: count }, (_, i) => ({
      id: id + i,
      title: topic + " components tutorial " + i,
      url: "https://" + site + "/" + id + "/" + i,
      syncing: false,
    })),
  );
}
const react = () => section("r", "React", "React");
const angular = () => section("a", "Angular", "Angular");
const css = () => section("c", "CSS", "CSS", 1);
const other = () => section("p", "Python", "Python");
function data(...children: Node[]) {
  const branch = folder("l", "Learn", ...children);
  return {
    ...projectTree([folder("0", "", folder("b", "Bookmarks bar", branch))]),
    contexts: new Map<string, string>(),
  };
}
async function wrappers(library: ReturnType<typeof data>, learned: string[] = []) {
  return (await analyzeCleanup(library, t, learned)).filter(
    (r) => "name" in r && r.name === "Frontend",
  );
}

it("groups corroborated leaf topics without dismantling single-page folders or removing nested folders", async () => {
  const nested = folder("z", "Vue", section("zz", "Guides", "Vue"));
  const library = data(react(), angular(), css(), other(), nested, folder("empty", "HTML"));
  const before = structuredClone(library);
  const rows = await analyzeCleanup(library, t);
  const group = rows.find((r) => "name" in r && r.name === "Frontend");
  expect(group).toEqual({
    kind: "merge",
    reason: "family",
    source: "r",
    companions: ["a", "c"],
    name: "Frontend",
  });
  const { operations, removesEmpty } = planCleanup(library, rows, new Set(["r"]));
  expect(operations).toEqual([
    { type: "create", key: "new:r", parentId: "l", title: "Frontend" },
    ...["r", "a", "c"].map((id) => ({ type: "move", id, parentId: "new:r" })),
  ]);
  expect(removesEmpty).toBe(false);
  expect(library).toEqual(before);
});

it("requires a broad parent, varied siblings, independent sites and a free destination", async () => {
  const named = data(react(), angular(), css(), other());
  named.folders.find((f) => f.id === "l")!.name = "Project Orion";
  for (const library of [
    named,
    data(react(), angular(), other()),
    data(react(), angular(), css(), section("v", "Vue", "Vue")),
    data(react(), angular(), css(), other(), folder("taken", "Front-end")),
    data(
      section("r", "React", "React", 2, "a.school.test"),
      section("a", "Angular", "Angular", 2, "b.school.test"),
      other(),
      section("o", "Docker", "Docker"),
    ),
  ])
    expect(await wrappers(library)).toEqual([]);
});

it("respects keywords, learned choices, sync boundaries, protected descendants and private pages", async () => {
  const library = data(react(), angular(), css(), other());
  library.contexts.set("l", "My project");
  expect(await wrappers(library)).toEqual([]);
  library.contexts.clear();
  expect(await wrappers(library, ["frontend"])).toEqual([]);
  expect(await wrappers(library, ["Learn"])).toEqual([]);
  const bad = react();
  bad.children![1]!.url = "http://localhost:5000";
  for (const f of [
    { ...react(), syncing: true },
    { ...react(), unmodifiable: "managed" as const },
    bad,
  ]) {
    expect(await wrappers(data(f, angular(), other(), section("k", "Docker", "Docker")))).toEqual(
      [],
    );
  }
});

it("never uses project labels, keywords, notes, aliases of one subject or tracking copies as independent support", async () => {
  const fake = section("r", "React", "Holiday");
  fake.children![0]!.url = "https://docs.test/React";
  const tracking = section("t", "React", "React");
  tracking.children![1]!.url = tracking.children![0]!.url + "?utm_source=copy";
  for (const a of [
    fake,
    tracking,
    section("r", "React roadmap", "React"),
    section("r", "AngularJS", "Angular"),
  ]) {
    const lib = data(a, angular(), other(), section("k", "Docker", "Docker"));
    for (const page of lib.bookmarks) {
      page.tags = ["React"];
      page.note = "React";
      page.topicNames = ["React"];
      page.namingTopicNames = ["React"];
    }
    expect(await wrappers(lib)).toEqual([]);
  }
});

it("does not count the same canonical bookmark toward two sibling subjects", async () => {
  const r = react();
  const a = angular();
  const original = r.children![0]!;
  a.children![0]!.url = original.url + "?utm_source=copy";
  const library = data(r, a, other(), section("k", "Docker", "Docker"));
  expect(await wrappers(library)).toEqual([]);
});

it("can recognize two out of five across independent sites only when every other page is unclassified", async () => {
  const find = async (branch: Node) =>
    wrappers(data(branch, angular(), other(), section("k", "Docker", "Docker")));
  const branch = section("r", "React", "React", 5);
  const pages = branch.children!;
  for (const p of pages.slice(2)) p.title = "Untitled";
  expect(await find(branch)).toEqual([]);
  pages[1]!.url = "https://independent.test/article";
  expect(await find(branch)).toHaveLength(1);
  expect(await find({ ...branch, title: "ReactJS" })).toEqual([]);
  const extra = { ...pages[2]!, id: "r5", url: "https://extra.test/article" };
  expect(await find({ ...branch, children: [...pages, extra] })).toEqual([]);
  pages[4]!.title = "Vue components";
  expect(await find(branch)).toEqual([]);
});
