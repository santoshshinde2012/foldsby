import { expect, it } from "vitest";
import { t } from "../../i18n";
import { projectTree } from "../../lib/bookmarks/manager";
import { inheritedContexts } from "../../lib/bookmarks/folder-context";
import { searchBookmarks } from "../../lib/bookmarks/search";
import { planCleanup } from "./cleanup-plan";
import { reviewCleanup } from "./cleanup";
import { topicKeywords } from "./topic-keywords";

function library(
  title = "Aperture and shutter speed",
  url = "https://studio.test/lens/exposure?q=hidden",
) {
  const tree = projectTree([
    {
      id: "0",
      title: "",
      syncing: false,
      children: [
        {
          id: "bar",
          parentId: "0",
          title: "Bookmarks bar",
          syncing: false,
          children: [
            {
              id: "shelf",
              parentId: "bar",
              title: "Shelf",
              syncing: false,
              children: [
                {
                  id: "f",
                  parentId: "shelf",
                  title: "Links",
                  syncing: false,
                  children: [{ id: "p", parentId: "f", title, url, syncing: false }],
                },
              ],
            },
          ],
        },
      ],
    },
  ]);
  return { ...tree, contexts: new Map<string, string>() };
}

it("offers an optional search alias for a lone page and never a native operation", async () => {
  const data = library();
  const before = structuredClone(data);
  const rows = await reviewCleanup(data, t);
  const draft = topicKeywords(data, rows);
  expect(draft).toEqual(new Map([["f", "Photography, photos"]]));
  expect(planCleanup(data, rows, new Set(["f"])).operations).toEqual([]);
  expect(searchBookmarks(data.bookmarks, "photos")).toHaveLength(0);
  const contexts = inheritedContexts(data.folders, draft);
  const pages = data.bookmarks.map((b) => ({ ...b, folderContext: contexts.get(b.parentId)! }));
  expect(searchBookmarks(pages, "photos").map((hit) => hit.bm.id)).toEqual(["p"]);
  expect(data).toEqual(before);
});
it("does not replace explicit or inherited preferences or bypass protection", async () => {
  const data = library();
  const rows = await reviewCleanup(data, t);
  for (const id of ["shelf", "f"]) {
    expect(topicKeywords({ ...data, contexts: new Map([[id, "My keywords"]]) }, rows).size).toBe(0);
    const folder = data.folders.find((f) => f.id === id)!;
    expect(topicKeywords(data, rows, [folder.name]).size).toBe(0);
    expect(
      topicKeywords(
        {
          ...data,
          folders: data.folders.map((f) =>
            f.id === id ? { ...f, unmodifiable: "managed" as const } : f,
          ),
        },
        rows,
      ).size,
    ).toBe(0);
  }
  expect(
    topicKeywords({ ...data, folders: data.folders.map((f) => ({ ...f, totalCount: 2 })) }, rows)
      .size,
  ).toBe(0);
});
it.each([
  ["Home", "https://tenant.firebaseapp.com/"],
  ["", "https://site.staging.example.test/"],
  ["React or Vue", "https://example.test/"],
  ["Login", "https://private.test/"],
  ["Dashboard", "http://localhost/"],
])(
  "keeps uncertain, hosted and private pages out of the keyword planner (%s)",
  async (title, url) => {
    const data = library(title, url);
    expect(topicKeywords(data, await reviewCleanup(data, t)).size).toBe(0);
  },
);
