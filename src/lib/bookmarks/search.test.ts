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
