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
