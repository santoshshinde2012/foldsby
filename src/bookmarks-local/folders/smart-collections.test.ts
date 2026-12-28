import { expect, it } from "vitest";
import { t } from "../../i18n";
import { projectTree } from "../../lib/bookmarks/manager";
import { searchBookmarks } from "../../lib/bookmarks/search";
import { reviewCleanup } from "./cleanup";
import { smartCollections } from "./smart-collections";

function library(host = "chart.test", syncing = false) {
  function shelf(id: string, title: string, site: string, sync: boolean) {
    return {
      id,
      title: id,
      parentId: "bar",
      syncing: sync,
      children: [
        {
          id: id + "-links",
          parentId: id,
          title: "Links",
          syncing: sync,
          children: [
            {
              id: id + "-page",
              parentId: id + "-links",
              title,
              url: "https://" + site + "/item?utm_source=hidden",
              syncing: sync,
            },
          ],
        },
      ],
    };
  }
  const tree = projectTree([
    {
      id: "0",
      title: "",
      syncing: false,
      children: [
        {
          id: "bar",
          title: "Bookmarks bar",
          parentId: "0",
          syncing: false,
          children: [
            shelf("North", "Aperture and shutter speed", "studio.test", false),
            shelf("South", "Flowchart diagram with connectors", host, syncing),
          ],
        },
      ],
    },
  ]);
  return { ...tree, contexts: new Map<string, string>() };
}
it("connects separate branches by searchable terms without changing either path or including site text", async () => {
  const data = library(),
    before = structuredClone(data);
  const rows = await reviewCleanup(data, t);
  const groups = await smartCollections(data, rows, []);
  expect(groups).toEqual([
    {
      name: "Visual arts",
      members: [
        { id: "North-links", topic: "Photography", context: "Photography, photos, Visual arts" },
        { id: "South-links", topic: "Diagramming", context: "Diagramming, diagrams, Visual arts" },
      ],
    },
  ]);
  expect(data).toEqual(before);
  expect(searchBookmarks(data.bookmarks, "Visual arts")).toHaveLength(0);
  const keywords = new Map(groups[0]!.members.map((m) => [m.id, m.context]));
  const pages = data.bookmarks.map((page) => ({
    ...page,
    folderContext: keywords.get(page.parentId)!,
  }));
  expect(
    searchBookmarks(pages, "Visual arts")
      .map((hit) => hit.bm.id)
      .sort(),
  ).toEqual(["North-page", "South-page"]);
});
it("does not force a group across scopes, ambiguous rows, duplicate pages or protected paths", async () => {
  const data = library();
  const rows = await reviewCleanup(data, t);
  for (const candidate of [
    library("assets.studio.test"),
    library("studio.test"),
    library("chart.test", true),
    library("localhost"),
    { ...data, contexts: new Map([["North", "user terms"]]) },
  ]) {
    expect(await smartCollections(candidate, rows, [])).toEqual([]);
  }
  expect(await smartCollections(data, rows, ["South"])).toEqual([]);
  expect(await smartCollections(data, rows.slice(0, 1), [])).toEqual([]);
  expect(
    await smartCollections(
      data,
      [rows[0]!, { kind: "semantic", reason: "wait", clues: [], source: "South-links" }],
      [],
    ),
  ).toEqual([]);
  expect(
    await smartCollections(
      data,
      [rows[0]!, { kind: "empty", reason: "vacant", source: "South-links" }],
      [],
    ),
  ).toEqual([]);
  expect(
    await smartCollections(
      data,
      [
        rows[0]!,
        {
          kind: "semantic",
          topic: "Diagramming",
          reason: "recurring",
          clues: ["library"],
          source: "South-links",
        },
      ],
      [],
    ),
  ).toEqual([]);
});
it("honors cancellation while collecting sites", async () => {
  const data = library();
  await expect(
    smartCollections(data, await reviewCleanup(data, t), [], async () => {
      throw new Error("cancel");
    }),
  ).rejects.toThrow("cancel");
});
