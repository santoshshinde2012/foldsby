import { afterEach, expect, it, vi } from "vitest";
import { projectTree } from "../lib/bookmarks/manager";
import { bulkMoveBookmarks, duplicateKeepIds, emptiedByMove } from "./bulk-triage";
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

afterEach(() => vi.unstubAllGlobals());

function fixture() {
  type Node = chrome.bookmarks.BookmarkTreeNode;
  const page = (id: string): Node => ({
    id,
    title: id,
    syncing: false,
    url: "https://example.test/" + id,
    parentId: "3",
  });
  const articles = [page("a"), page("b")];
  const nested: Node = { syncing: false, id: "5", title: "Nested", parentId: "3", children: [] };
  const source: Node = {
    syncing: false,
    id: "3",
    title: "Articles",
    parentId: "2",
    children: [...articles, nested],
  };
  const parent: Node = {
    syncing: false,
    id: "2",
    title: "Projects",
    parentId: "1",
    children: [source],
  };
  const target: Node = { syncing: false, id: "4", title: "Archive", parentId: "1", children: [] };
  const bar: Node = {
    syncing: false,
    id: "1",
    title: "Bar",
    parentId: "0",
    children: [parent, target],
  };
  const tree: Node[] = [{ syncing: false, id: "0", title: "", children: [bar] }];
  const move = vi.fn();
  vi.stubGlobal("chrome", {
    storage: { session: { get: async () => ({}) } },
    bookmarks: { getTree: async () => tree, move },
  });
  const { bookmarks, folders } = projectTree(tree);
  return {
    bookmarks,
    folders,
    move,
    source,
    actualTarget: target,
    target: folders.find((folder) => folder.id === target.id)!,
  };
}

it("refuses to empty a user folder via bulk move without explicit confirmation", async () => {
  const { bookmarks, target, move } = fixture();
  await expect(bulkMoveBookmarks(bookmarks, target)).rejects.toThrow();
  expect(move).not.toHaveBeenCalled();
});

it("checks every selected bookmark before a bulk move starts", async () => {
  const { bookmarks, target, source, move, folders } = fixture();
  const approved = emptiedByMove(bookmarks, target.id, folders);
  source.children![1]!.title = "Edited after review";
  await expect(bulkMoveBookmarks(bookmarks, target, approved)).rejects.toThrow();
  expect(move).not.toHaveBeenCalled();
});

it("confirms the full list of affected folders, excluding Chrome roots", async () => {
  const { bookmarks, target, folders, move } = fixture();
  const approved = emptiedByMove(bookmarks, target.id, folders);
  expect(approved.map((f) => f.path)).toEqual(["Bar / Projects / Articles", "Bar / Projects"]);
  await bulkMoveBookmarks(bookmarks, target, approved);
  expect(move.mock.calls).toEqual([
    ["a", { parentId: "4" }],
    ["b", { parentId: "4" }],
  ]);
});

it("allows partial moves and moving all pages deeper without an empty-folder warning", async () => {
  const { bookmarks, target, folders, move } = fixture();
  const child = folders.find((f) => f.id === "5")!;
  expect(emptiedByMove(bookmarks, child.id, folders)).toEqual([]);
  expect(emptiedByMove(bookmarks, "2", folders).map((f) => f.id)).toEqual(["3"]);
  await bulkMoveBookmarks(bookmarks.slice(0, 1), target);
  expect(move).toHaveBeenCalledOnce();
});

it("refuses a previously safe move if the only unselected bookmark disappears", async () => {
  const { bookmarks, target, source, move } = fixture();
  source.children!.splice(1, 1);
  await expect(bulkMoveBookmarks(bookmarks.slice(0, 1), target)).rejects.toThrow();
  expect(move).not.toHaveBeenCalled();
});

it("requires the same affected folder identities and destination at commit time", async () => {
  const { bookmarks, target, folders, move, actualTarget } = fixture();
  const approved = emptiedByMove(bookmarks, target.id, folders);
  const replaced = approved.map((f) => ({ ...f, id: "other-" + f.id }));
  await expect(bulkMoveBookmarks(bookmarks, target, replaced)).rejects.toThrow();
  actualTarget.title = "Renamed";
  await expect(bulkMoveBookmarks(bookmarks, target, approved)).rejects.toThrow();
  expect(move).not.toHaveBeenCalled();
});
