import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import type { CleanupLibrary } from "./cleanup-signals";
import { benchmarkPredictions, fitFolderPredictor } from "./folder-prediction";
import { singleSignals } from "./single-signals";

type Node = chrome.bookmarks.BookmarkTreeNode;
function shelf(
  id: string,
  word: string,
  { site = "atlas.test", count = 3, syncing = false } = {},
): Node {
  return {
    id,
    title: id,
    syncing,
    parentId: syncing ? "cloud" : "bar",
    children: Array.from({ length: count }, (_, i) => ({
      id: id + i,
      parentId: id,
      title: word,
      dateAdded: i,
      url: `https://${site}/${id.charCodeAt(0)}/${i}`,
      syncing,
    })),
  };
}
function library(...folders: Node[]): CleanupLibrary {
  const roots = [false, true].map((syncing) => ({
    id: syncing ? "cloud" : "bar",
    parentId: "0",
    title: "Bookmarks bar",
    syncing,
    children: folders.filter((folder) => folder.syncing === syncing),
  }));
  return { ...projectTree(roots), contexts: new Map() };
}
const zero = { tested: 0, correct: 0, baselineCorrect: 0 };
const balanced = { tested: 2, correct: 2, baselineCorrect: 0 };

it("recovers two topics on a shared host without matching vocabulary or folder labels", async () => {
  const a = shelf("a", "photography"),
    b = shelf("b", "itinerary");
  a.children![2]!.title = "portrait photos";
  b.children![2]!.title = "hotel bookings";
  const data = library(a, b);
  const copy = structuredClone(data);
  expect(await benchmarkPredictions(data)).toEqual(balanced);
  expect(data).toEqual(copy);
});

it("learns title and URL path terms in the same space when sites differ", async () => {
  const a = shelf("a", "rhubarb"),
    b = shelf("b", "brassware");
  for (const [node, subject] of [
    [a, "rhubarb"],
    [b, "brassware"],
  ] as const) {
    Object.assign(node.children![2]!, { title: "", url: "https://elsewhere.test/" + subject });
  }
  expect(await benchmarkPredictions(library(a, b))).toEqual(balanced);
});

it("fits both methods without the held-out pages, ignoring notes, folder labels, queries and fragments", async () => {
  const a = shelf("a", ""),
    b = shelf("b", "");
  for (const node of [a, b]) {
    node.title = node.id === "a" ? "Rhubarb" : "Brassware";
    for (const child of node.children!) child.url += "?q=" + node.title + "#" + node.title;
    node.children![2]!.title = node.title;
  }
  const data = library(a, b);
  for (const page of data.bookmarks) {
    page.note = page.folderName;
    page.folderContext = page.folderName;
    page.tags = [page.folderName];
  }
  expect(await benchmarkPredictions(data)).toEqual({ ...zero, tested: 2 });
});

it("counts a tie as a miss even for shared positive evidence", async () => {
  const data = library(shelf("a", "gallery"), shelf("b", "gallery"));
  data.bookmarks[0]!.title = "";
  data.bookmarks[3]!.title = "";
  expect(await benchmarkPredictions(data)).toEqual({ ...zero, tested: 2 });
});

it("keeps a distinct site-only baseline and tests the newest page deterministically", async () => {
  const a = shelf("a", "", { site: "alpha.test" }),
    b = shelf("b", "", { site: "beta.test" });
  const data = library(a, b);
  expect(await benchmarkPredictions(data)).toEqual({ ...balanced, baselineCorrect: 2 });
  [a.children![2]!.url, b.children![2]!.url] = [b.children![2]!.url!, a.children![2]!.url!];
  const swapped = library(a, b);
  expect(await benchmarkPredictions(swapped)).toEqual({ ...zero, tested: 2 });
  swapped.folders.reverse();
  swapped.bookmarks.reverse();
  expect(await benchmarkPredictions(swapped)).toEqual({ ...zero, tested: 2 });
});

it("removes every copy of a canonical page including copies in different folders", async () => {
  const a = shelf("a", "rhubarb"),
    b = shelf("b", "marble");
  b.children![0]!.url = "http://www.atlas.test/97/0/?utm_source=reader";
  expect(await benchmarkPredictions(library(a, b, shelf("c", "lilac")))).toEqual(zero);
  a.children![1]!.url = a.children![0]!.url!;
  expect(await benchmarkPredictions(library(a, shelf("d", "lilac")))).toEqual(zero);
});

it.each([
  "http://192.168.0.4/a",
  "https://host.test/%72eset/password",
  "https://me:secret@host.test/a",
  "chrome://settings/",
  "https://host.test/auth/callback",
])("excludes an unsafe page from eligibility %#", async (url) => {
  const a = shelf("a", "rhubarb");
  a.children![2]!.url = url;
  expect(await benchmarkPredictions(library(a, shelf("b", "marble")))).toEqual(zero);
});

it("protects managed, permanent, unnamed and keyword-protected paths", async () => {
  const a = shelf("a", "rhubarb");
  const b = shelf("b", "marble");
  b.title = "";
  const c = shelf("c", "lilac");
  c.unmodifiable = "managed";
  const d = shelf("d", "orchard");
  d.folderType = "other";
  const e = shelf("e", "garden");
  e.children![1]!.unmodifiable = "managed";
  const f = shelf("f", "apples");
  const data = library(a, b, c, d, e, f);
  data.contexts = new Map([["f", "oranges"]]);
  expect(await benchmarkPredictions(data)).toEqual(zero);
});

it("requires two competing folders per sync scope and never compares across them", async () => {
  const a = shelf("a", "rhubarb"),
    b = shelf("b", "marble"),
    c = shelf("c", "rhubarb", { syncing: true }),
    d = shelf("d", "marble", { syncing: true });
  expect(await benchmarkPredictions(library(a, c))).toEqual(zero);
  expect(await benchmarkPredictions(library(a, b, c))).toEqual(balanced);
  expect(await benchmarkPredictions(library(a, b, c, d))).toEqual({
    tested: 4,
    correct: 4,
    baselineCorrect: 0,
  });
});

it("uses bounded recent training examples per folder, irrespective of input order", async () => {
  const a = shelf("a", "", { count: 75 }),
    b = shelf("b", "", { count: 75 });
  for (const node of [a, b]) {
    for (const child of node.children!.slice(0, 42))
      child.url = child.url!.replace("atlas", node.id);
    node.children![74]!.url = node.children![74]!.url!.replace("atlas", node.id);
  }
  const data = library(a, b);
  expect(await benchmarkPredictions(data)).toEqual({ ...zero, tested: 2 });
  data.bookmarks.reverse();
  expect(await benchmarkPredictions(data)).toEqual({ ...zero, tested: 2 });
});

it("propagates cancellation while scanning a large synthetic library", async () => {
  const data = library(shelf("a", "pears", { count: 500 }), shelf("b", "apples"));
  let checks = 0;
  await expect(
    benchmarkPredictions(data, async () => {
      if (++checks === 3) throw new Error("cancelled");
    }),
  ).rejects.toThrow("cancelled");
});

it("uses native IDs to break equal save-time ties even after a manual reorder", async () => {
  const a = shelf("a", "", { site: "alpha.test" }),
    b = shelf("b", "", { site: "beta.test" });
  for (const folder of [a, b]) {
    for (const page of folder.children!) page.dateAdded = 0;
    folder.children![2]!.url = "https://unknown.test/" + folder.id.charCodeAt(0);
  }
  const data = library(a, b);
  expect(await benchmarkPredictions(data)).toEqual({ ...zero, tested: 2 });
  data.bookmarks.reverse();
  expect(await benchmarkPredictions(data)).toEqual({ ...zero, tested: 2 });
});

it("discards an entire overly common graph feature and keeps the independent site baseline", async () => {
  const training = new Map<string, ReturnType<typeof signals>[]>();
  function signals(n: number, title = "rhubarb") {
    return singleSignals({ title, url: "https://atlas.test/" + n })!;
  }
  for (let i = 0; i < 129; i++) training.set(String(i), [signals(i), signals(200 + i, "")]);
  training.get("0")!.push(signals(500));
  const predict = await fitFolderPredictor(training);
  expect(predict(signals(600))).toEqual({ folderId: undefined, baselineId: "0" });
});

it("rolls up public pages only within a permitted native path", async () => {
  const child = shelf("c", "marble");
  child.parentId = "d";
  const parent = shelf("d", "", { count: 0 });
  parent.children = [child];
  const data = library(shelf("a", "rhubarb"), parent);
  expect(await benchmarkPredictions(data)).toEqual(balanced);
  data.contexts = new Map([["d", "personal"]]);
  expect(await benchmarkPredictions(data)).toEqual(zero);
});

function signal(host: string, title = "", id = 0) {
  return singleSignals({ title, url: "https://" + host + ".test/" + id })!;
}

it("keeps a site distinctive when one folder contains many pages from it", async () => {
  const training = new Map([
    ["archive", Array.from({ length: 16 }, (_, i) => signal("atlas", "edition" + i, i))],
    ["garden", [signal("north", "rhubarb"), signal("south", "rhubarb")]],
  ]);
  const predict = await fitFolderPredictor(training);
  expect(predict(signal("atlas", "rhubarb")).folderId).toBe("archive");
});

it("learns a recurring hostname label across sites and keeps the exact-site control independent", async () => {
  const predict = await fitFolderPredictor(
    new Map([
      ["notes", [signal("blog.atlas"), signal("blog.orchid")]],
      ["recipes", [signal("pepper"), signal("salt")]],
    ]),
  );
  expect(predict(signal("blog.north"))).toEqual({ folderId: "notes", baselineId: undefined });
  expect(predict(signal("salt.north")).folderId).toBeUndefined();
});

it("generalizes a repeated site to an unseen host only for unambiguous labels", async () => {
  const predict = await fitFolderPredictor(
    new Map([
      ["a", [signal("atlas"), signal("atlas", "", 1)]],
      ["b", [signal("orchid"), signal("orchid", "", 1)]],
      ["c", [signal("north"), signal("south")]],
    ]),
  );
  expect(predict(signal("archive.atlas")).folderId).toBe("a");
  expect(predict(signal("news.atlas.orchid")).folderId).toBeUndefined();
});

it("does not duplicate exact-site votes for hosts with more labels", async () => {
  const predict = await fitFolderPredictor(
    new Map([
      ["a", [signal("leaf.atlas", "", 1), signal("leaf.atlas", "", 2), signal("north")]],
      ["b", [signal("leaf.atlas", "", 3), signal("leaf.atlas", "", 4), signal("news.south")]],
    ]),
  );
  expect(predict(signal("leaf.atlas"))).toEqual({ folderId: undefined, baselineId: undefined });
  expect(predict(signal("other.leaf.atlas")).folderId).toBeUndefined();
});
