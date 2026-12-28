import { expect, it } from "vitest";
import { searchBookmarks, type ManagerBookmark } from "./search";

const base: ManagerBookmark = {
  id: "page",
  title: "Field guide",
  url: "https://example.test/guide",
  host: "example.test",
  parentId: "14",
  folderName: "Reading",
  folderPath: "Bar / Reading",
  dateAdded: 100,
};

it("matches context alongside bookmark text and keeps every required word", () => {
  const item = { ...base, folderContext: "Travels wildlife" };
  expect(searchBookmarks([item], "wildlife guide")).toHaveLength(1);
  expect(searchBookmarks([item], "wildlife trail")).toEqual([]);
  expect(searchBookmarks([item], "wildlife")[0]?.bm.note).toBeUndefined();
});

it("ranks literal page evidence above a shared folder description", () => {
  const rows = [
    { ...base, id: "context", folderContext: "Orchids" },
    { ...base, id: "folder", folderPath: "Bar / Orchids" },
    { ...base, id: "note", note: "Orchids" },
    { ...base, id: "title", title: "Orchids" },
  ];
  expect(searchBookmarks(rows, "orchids").map(({ bm }) => bm.id)).toEqual([
    "title",
    "note",
    "folder",
    "context",
  ]);
});

it.each(["旅行", "Путешествия", "यात्रा", "رحلات", "Café"])(
  "matches multilingual folder text for %s",
  (term) => {
    const item = { ...base, folderContext: term.normalize("NFD") };
    expect(searchBookmarks([item], term)).toHaveLength(1);
  },
);

it("leaves unrelated queries, date boosts and empty-query sort unchanged", () => {
  const plain = [base, { ...base, id: "other", dateAdded: 500 }];
  const edited = plain.map((bm) => ({ ...bm, folderContext: "Wildlife" }));
  for (const query of ["", "guide", "guide last week", "example.test", "read"]) {
    const rank = (items: ManagerBookmark[]) =>
      searchBookmarks(items, query, { now: 1000 }).map(({ bm, score }) => [bm.id, score]);
    expect(rank(edited)).toEqual(rank(plain));
  }
});

it("filters by a complete collection term even when unrelated pages match a normal search", () => {
  const pages = [
    { ...base, id: "title", title: "Visual arts" },
    { ...base, id: "long", folderContext: "Visual arts classes" },
    { ...base, id: "split", folderContext: "Visual, Arts" },
    { ...base, id: "old", folderContext: "Photography, Visual arts\nTutorials" },
    { ...base, id: "recent", folderContext: "Design、Visual arts", dateAdded: 150 },
  ];
  const exact = "collection:Visual arts";
  expect(searchBookmarks(pages, "Visual arts").length).toBeGreaterThan(2);
  expect(searchBookmarks(pages, exact).map((hit) => hit.bm.id)).toEqual(["recent", "old"]);
  expect(searchBookmarks(pages, " COLLECTION:  VISUAL   ARTS ", { limit: 1 })[0]?.bm.id).toBe(
    "recent",
  );
  expect(searchBookmarks(pages, "collection:")).toEqual([]);
  expect(searchBookmarks(pages, "collection:visual")).toHaveLength(1);
  expect(
    searchBookmarks(
      [{ ...base, folderContext: "Photos, Café & travel" }],
      "collection:cafe\u0301 & travel",
    ),
  ).toHaveLength(1);
});
