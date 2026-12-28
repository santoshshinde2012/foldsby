import { expect, it } from "vitest";
import { t } from "../../i18n";
import { projectTree } from "../../lib/bookmarks/manager";
import { analyzeCollections } from "./collection-analysis";
import { rankCollections } from "./collection-graph";
import type { NativeCollection } from "./native-collections";

type Node = chrome.bookmarks.BookmarkTreeNode;
const folder = (id: string, ...children: Node[]): Node => ({
  id,
  title: id,
  children,
  syncing: false,
});
const leaf = (id: string, title: string, site = id) =>
  folder(id, {
    id: id + "-page",
    title,
    url: "https://" + site + ".test/topic?token=never-include",
    syncing: false,
  });
function tree(first: Node[], second: Node[] = []) {
  const root = folder(
    "0",
    { ...folder("bar", ...first), folderType: "bookmarks-bar" },
    { ...folder("other", ...second), folderType: "other" },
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
it("reports only aggregate scan data and counts actual crossings, not the number of groups", async () => {
  const data = tree(
    [folder("Empty"), leaf("Links", "Aperture and shutter speed")],
    [leaf("Saved", "Flowchart diagram with connectors")],
  );
  const before = structuredClone(data);
  const result = await analyzeCollections(data, t, []);
  expect(result.analysis).toMatchObject({
    bookmarks: 2,
    folders: 3,
    emptyFolders: 1,
    singletons: 2,
    benchmark: { tested: 0, correct: 0, baselineCorrect: 0 },
  });
  expect(result.analysis.elapsedMs).toBeGreaterThanOrEqual(0);
  expect(result.native.map((g) => g.name)).toEqual(["Visual arts"]);
  expect(result.analysis.evidence.get("Links")).toEqual({ sites: 2, topics: 2, crossings: 1 });
  expect(result.analysis.evidence.size).toBe(1);
  expect(JSON.stringify(result)).not.toContain("never-include");
  expect(data).toEqual(before);
});
it("keeps the analysis available without proposals and excludes parents containing empty children from the empty count", async () => {
  const data = tree([folder("Shelf", folder("Unused"))]);
  const result = await analyzeCollections(data, t, []);
  expect(result.native).toEqual([]);
  expect(result.analysis).toMatchObject({
    emptyFolders: 1,
    singletons: 0,
    folders: 2,
    bookmarks: 0,
  });
  expect(result.analysis.evidence.size).toBe(0);
});
it("ranks existing proposals by disruption and shared evidence, without creating new edges across sync scopes", async () => {
  const data = tree(
    [
      leaf("a", "aperture speed"),
      leaf("b", "diagram tool"),
      leaf("c", "studio camera"),
      leaf("d", "studio camera", "shop.d"),
      leaf("e", "studio camera"),
    ],
    [leaf("f", "studio camera")],
  );
  const make = (name: string, ids: string[], crossRoot = false): NativeCollection => ({
    name,
    parentId: "bar",
    crossRoot,
    members: ids.map((id) => ({ id, topic: "Photography" })),
  });
  const groups = [
    make("Cross", ["e", "f"], true),
    make("Loose", ["a", "b"]),
    make("Close", ["c", "d"]),
  ];
  const before = structuredClone(groups);
  const result = await rankCollections(data, groups);
  expect(result.ranked.map((g) => g.name)).toEqual(["Close", "Loose", "Cross"]);
  expect(result.evidence.get("c")).toEqual({ topics: 1, sites: 2, crossings: 0 });
  expect(groups).toEqual(before);
  expect(new Set(result.ranked)).toEqual(new Set(groups));
});
it("stops graph analysis on a cancelled scan", async () => {
  const data = tree([leaf("A", "Photography")]);
  await expect(
    analyzeCollections(data, t, [], async () => {
      throw new Error("stop");
    }),
  ).rejects.toThrow("stop");
});

it("keeps a learned ancestor out of both the predictor and the comparison", async () => {
  function samples(id: string) {
    return folder(
      id,
      ...[0, 1, 2].map((i) => ({
        id: id + i,
        title: id,
        url: "https://shared.test/" + id + "/" + i,
        syncing: false,
      })),
    );
  }
  const data = tree([folder("My archive", samples("Pottery")), samples("Painting")]);
  expect((await analyzeCollections(data, t, [])).analysis.benchmark.tested).toBe(2);
  expect((await analyzeCollections(data, t, ["My archive"])).analysis.benchmark.tested).toBe(0);
});

it("allows cancellation while scoring a single large collection", async () => {
  const pages = Array.from({ length: 256 }, (_, i) => leaf("node" + i, "Photography"));
  const data = tree(pages);
  const group = {
    name: "Visual arts",
    parentId: "bar",
    crossRoot: false,
    members: pages.map(({ id }) => ({ id, topic: "Photography" })),
  };
  // Two checkpoints for folders, two for bookmarks, one to start the group.
  let checkpoints = 0;
  await expect(
    rankCollections(data, [group], async () => {
      if (++checkpoints === 6) throw new Error("cancelled");
    }),
  ).rejects.toThrow("cancelled");
});

it("reproduces the example benchmark across shared sites, distinct sites and one ambiguous page", async () => {
  const names = [
    "Pottery",
    "Botany",
    "Ceramics",
    "Running",
    "Baking",
    "Travel",
    "Poetry",
    "Cycling",
  ];
  const titles = ["Guides", "Ideas", "Techniques", "Workshops", "Tutorial", "Research"];
  const shelves = names.map((name, j) => {
    const site = [1, 3, 5].includes(j) ? "west" + j : "shared";
    return folder(
      name,
      ...titles.map((title, i) => ({
        id: name + i,
        title: (name === "Poetry" && i === 5 ? "Anthology" : name) + " " + title,
        url: "https://" + site + ".test/" + j + "/" + i,
        dateAdded: i,
        syncing: false,
      })),
    );
  });
  const hobby = folder(
    "Hobbies",
    { id: "h", title: "Hobbies index", url: "https://retained.test/Hobbies", syncing: false },
    leaf("Links", "Aperture and shutter speed", "studio"),
  );
  const tool = folder(
    "Tools",
    { id: "t", title: "Tools index", url: "https://retained.test/Tools", syncing: false },
    leaf("Saved", "Flowchart diagram with connectors", "chart"),
  );
  const scan = await analyzeCollections(tree([hobby, tool, ...shelves]), t, []);
  expect(scan.analysis).toMatchObject({
    bookmarks: 52,
    folders: 12,
    singletons: 2,
    benchmark: { tested: 8, correct: 7, baselineCorrect: 3 },
  });
  expect(scan.native.map((group) => group.name)).toEqual(["Visual arts"]);
});
