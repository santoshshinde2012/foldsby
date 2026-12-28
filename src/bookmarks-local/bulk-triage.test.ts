import { expect, it } from "vitest";
import { duplicateKeepIds } from "./bulk-triage";
import { isOlderThanSixMonths, sortBookmarks } from "./library-sort";
import type { ManagerBookmark } from "../lib/bookmarks/search";

const row = (id: string, extras: Partial<ManagerBookmark> = {}): ManagerBookmark => ({
  id,
  title: id,
  url: `https://example.test/${id}`,
  host: extras.host ?? "example.test",
  parentId: extras.parentId ?? "1",
  folderName: "Inbox",
  folderPath: extras.folderPath ?? "Bar / Inbox",
  dateAdded: extras.dateAdded ?? 1,
  ...extras,
});

it("keeps the oldest duplicate and the more organized copy", () => {
  const groups = [
    {
      members: [
        row("old", { dateAdded: 1, parentId: "inbox" }),
        row("nested", { dateAdded: 9, parentId: "react" }),
      ],
    },
  ];
  const folders = [
    { id: "inbox", path: "Other bookmarks / Inbox" },
    { id: "react", path: "Other bookmarks / Dev / React" },
  ];
  expect(duplicateKeepIds(groups, "oldest", folders).keep[0]?.id).toBe("old");
  expect(duplicateKeepIds(groups, "organized", folders).keep[0]?.id).toBe("nested");
});

it("sorts and flags untagged or older bookmarks", () => {
  const items = [
    row("b", { title: "Beta", dateAdded: 20, host: "b.test" }),
    row("a", { title: "Alpha", dateAdded: 10, host: "a.test" }),
  ];
  expect(sortBookmarks(items, "az", false).map((item) => item.id)).toEqual(["a", "b"]);
  expect(sortBookmarks(items, "oldest", false).map((item) => item.id)).toEqual(["a", "b"]);
  expect(isOlderThanSixMonths(1, Date.UTC(2026, 11, 1))).toBe(true);
});
