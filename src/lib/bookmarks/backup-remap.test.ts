import { expect, it } from "vitest";
import { BookmarkRemapper, indexLiveLibrary } from "./backup-remap";
import type { BookmarkBackup } from "./backup";
import type { ManagerBookmark } from "./search";
import type { ManagerFolder } from "./manager";

const bookmark = (id: string, url: string): ManagerBookmark => ({
  id,
  title: id,
  url,
  host: "example.test",
  parentId: "2",
  folderName: "Travel",
  folderPath: "Bar / Travel",
  dateAdded: 1,
});

const folder = (id: string, path: string): ManagerFolder => ({
  id,
  name: path.split(" / ").at(-1) ?? path,
  path,
  parentId: "1",
  depth: 1,
  count: 0,
  totalCount: 0,
});

it("remaps notes, tags, metadata and folder context onto a new profile", () => {
  const backup: BookmarkBackup = {
    version: 1,
    exportedAt: 1,
    notes: [{ bookmarkId: "old", url: "https://example.test/a", note: "keep" }],
    contexts: [{ folderId: "old-folder", context: "summer routes", folderPath: "Bar / Travel" }],
    rules: [],
    tags: [{ bookmarkId: "old", url: "https://example.test/a", tags: ["trip"] }],
    metadata: [
      {
        bookmarkId: "old",
        url: "https://example.test/a",
        description: "coast",
        ogDescription: "",
        keywords: "",
        capturedAt: 1,
      },
    ],
  };
  const remapper = new BookmarkRemapper(
    indexLiveLibrary(
      [bookmark("new", "https://www.example.test/a")],
      [folder("live-folder", "Bar / Travel")],
    ),
  );
  const remapped = remapper.remap(backup);
  expect(remapped.notes[0]).toMatchObject({ bookmarkId: "new", note: "keep" });
  expect(remapped.tags[0]).toMatchObject({ bookmarkId: "new", tags: ["trip"] });
  expect(remapped.metadata[0]).toMatchObject({ bookmarkId: "new" });
  expect(remapped.contexts[0]).toMatchObject({ folderId: "live-folder", context: "summer routes" });
});

const url = "https://example.test/a";
const note = { bookmarkId: "old", url, note: "private" };
const backup: BookmarkBackup = {
  version: 1,
  exportedAt: 1,
  notes: [note],
  contexts: [],
  rules: [],
  tags: [],
  metadata: [],
};

it("uses a matching ID and URL, then a unique exact URL before a canonical match", () => {
  const alias = bookmark("alias", "https://www.example.test/a");
  const exact = bookmark("exact", url);
  const mapper = new BookmarkRemapper(indexLiveLibrary([alias, exact], []));
  expect(mapper.remap(backup).notes[0]?.bookmarkId).toBe("exact");
  const byId = new BookmarkRemapper(indexLiveLibrary([exact, bookmark("old", url)], []));
  expect(byId.remap(backup).notes).toEqual([note]);
});

it("rejects ambiguous exact and canonical URLs without selecting the first candidate", () => {
  for (const matched of [url, "https://www.example.test/a"]) {
    const mapper = new BookmarkRemapper(
      indexLiveLibrary([bookmark("1", matched), bookmark("2", matched)], []),
    );
    expect(() => mapper.remap(backup)).toThrow(/ambiguous/i);
  }
});

it("rejects multiple originals remapping to one bookmark, even across collections", () => {
  const mapper = new BookmarkRemapper(indexLiveLibrary([bookmark("1", url)], []));
  expect(() =>
    mapper.remap({ ...backup, notes: [note, { ...note, bookmarkId: "other" }] }),
  ).toThrow(/conflicting/i);
  expect(() =>
    mapper.remap({ ...backup, tags: [{ bookmarkId: "other", url, tags: ["tag"] }] }),
  ).toThrow(/conflicting/i);
});

it("keeps records with no safe live URL, leaving the note paused for review", () => {
  const mapper = new BookmarkRemapper(
    indexLiveLibrary(
      [
        bookmark("old", "http://example.test/a"),
        bookmark("creds", "https://user:pass@example.test/a"),
      ],
      [],
    ),
  );
  const tags = [{ bookmarkId: "old", url, tags: ["unsorted"] }];
  expect(mapper.remap({ ...backup, tags })).toMatchObject({
    notes: [{ ...note, paused: true }],
    tags,
  });
});

const context = { folderId: "old", folderPath: "Bar / Reading", context: "books" };
it("ignores a reused folder ID when the path no longer matches", () => {
  const mapper = new BookmarkRemapper(
    indexLiveLibrary([], [folder("old", "Bar / Work"), folder("new", context.folderPath)]),
  );
  expect(mapper.remap({ ...backup, contexts: [context] }).contexts).toEqual([
    { ...context, folderId: "new" },
  ]);
});

it("refuses missing, ambiguous, or conflicting folder destinations", () => {
  const first = folder("new", context.folderPath);
  const second = folder("other", context.folderPath);
  const original = { ...backup, contexts: [context] };
  expect(() =>
    new BookmarkRemapper(indexLiveLibrary([], [folder("old", "Bar / Other")])).remap(original),
  ).toThrow(/not found/i);
  expect(() => new BookmarkRemapper(indexLiveLibrary([], [first, second])).remap(original)).toThrow(
    /ambiguous/i,
  );
  const duplicate = { ...context, folderId: "other" };
  expect(() =>
    new BookmarkRemapper(indexLiveLibrary([], [first])).remap({
      ...backup,
      contexts: [context, duplicate],
    }),
  ).toThrow(/conflicting/i);
});

it("refuses to split a single bookmark's private records across two live destinations", () => {
  const other = "https://example.test/other";
  const mapper = new BookmarkRemapper(
    indexLiveLibrary([bookmark("1", url), bookmark("2", other)], []),
  );
  const tags = [{ bookmarkId: note.bookmarkId, url: other, tags: ["tag"] }];
  expect(() => mapper.remap({ ...backup, tags })).toThrow(/conflicting/i);
});

it("preserves inactive history after Undo with a unique live URL, independent of row order", () => {
  const next = { ...note, bookmarkId: "new", note: "updated" };
  const other = { ...note, bookmarkId: "second", url: "https://example.test/elsewhere" };
  const mapper = new BookmarkRemapper(
    indexLiveLibrary([bookmark(next.bookmarkId, url), bookmark("remapped", other.url)], []),
  );
  for (const notes of [
    [note, next, other],
    [next, note, other],
  ]) {
    const restored = mapper.remap({ ...backup, notes });
    expect(restored.notes).toHaveLength(3);
    expect(restored.notes).toEqual(
      expect.arrayContaining([
        { ...note, paused: true },
        next,
        { ...other, bookmarkId: "remapped" },
      ]),
    );
  }
});
