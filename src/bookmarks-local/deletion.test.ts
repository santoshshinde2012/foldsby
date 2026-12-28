import { afterEach, expect, it, vi } from "vitest";
import { bulkDeleteBookmarks, deleteDuplicates, duplicateKeepIds } from "./bulk-triage";
import {
  BULK_UNDO_KEY,
  readBulkUndo,
  undoBulkDelete,
  pendingDeletionParents,
  readDeletedDuplicate,
} from "./duplicate-undo";
import { editBookmark } from "./mutations";
import { findDuplicateBookmarks } from "../lib/bookmarks/dupes";
import { getManagerData } from "../lib/bookmarks/manager";

afterEach(() => vi.unstubAllGlobals());

type Node = chrome.bookmarks.BookmarkTreeNode;
const link = (id: string, slug = id): Node => ({
  id,
  title: "Bookmark " + id,
  parentId: "1",
  syncing: false,
  url: "https://example.test/" + slug,
  dateAdded: Number(id),
});

// Only the Chrome ports are simulated. Use the actual grouping, keep strategy,
// native removal, journaling and restore implementations from this checkout.
async function seed(children: Node[], refuseSessionWrite = false) {
  const session: Record<string, unknown> = {};
  let parentExists = true;
  const faults = {
    removeId: "",
    restoreTitle: "",
    session: refuseSessionWrite,
    restoring: false,
    keeperLoss: "",
    failAfterRemoval: false,
  };
  const restored: string[] = [];
  const nodes = new Map(children.map((node, index) => [node.id, { ...node, index }]));
  let nextId = 100;
  vi.stubGlobal("navigator", {
    locks: {
      request: async (_name: string, ...args: unknown[]) =>
        (args.at(-1) as (lock: object) => Promise<unknown>)({}),
    },
  });
  vi.stubGlobal("chrome", {
    storage: {
      local: { get: async () => ({}) },
      session: {
        get: async (key: string) => ({ [key]: session[key] }),
        set: async (values: Record<string, unknown>) => {
          if (faults.session) throw new Error("session storage quota exceeded");
          Object.assign(session, structuredClone(values));
          if (faults.keeperLoss && BULK_UNDO_KEY in values) nodes.delete(faults.keeperLoss);
        },
        remove: async (key: string) => {
          delete session[key];
        },
      },
    },
    bookmarks: {
      getTree: async () => [
        {
          id: "0",
          title: "",
          children: parentExists
            ? [
                {
                  id: "1",
                  parentId: "0",
                  title: "Bar",
                  syncing: false,
                  children: [...nodes.values()],
                },
              ]
            : [],
        },
      ],
      getChildren: async () => [...nodes.values()],
      get: async (id: string) => (nodes.has(id) ? [nodes.get(id)] : []),
      remove: async (id: string) => {
        if (id === faults.removeId || !nodes.has(id) || nodes.get(id)?.unmodifiable)
          throw new Error("not removable");
        nodes.delete(id);
        if (faults.failAfterRemoval) faults.session = true;
      },
      create: async (item: chrome.bookmarks.CreateDetails) => {
        if (!parentExists || item.title === faults.restoreTitle) throw new Error("Create refused");
        const id = String(++nextId);
        const created = {
          ...item,
          id,
          title: item.title ?? "",
          syncing: false,
          index: item.index ?? nodes.size,
        };
        nodes.set(id, created);
        restored.push(created.title);
        if (faults.restoring) faults.session = true;
        return created;
      },
    },
  });
  return {
    nodes,
    faults,
    restored,
    removeParent: () => {
      parentExists = false;
    },
    ...(await getManagerData()),
  };
}

it("normal bulk delete has an Undo record and Undo restores the URL", async () => {
  const { nodes, bookmarks } = await seed([link("2")]);
  await bulkDeleteBookmarks(bookmarks);
  expect(nodes.size).toBe(0);
  expect(await readBulkUndo()).toHaveLength(1);
  expect(await undoBulkDelete()).toBe(true);
  expect([...nodes.values()].map((n) => n.url)).toEqual([link("2").url]);
});

it("deleting an individual duplicate refuses a missing reviewed keeper", async () => {
  const { nodes, bookmarks } = await seed([link("2", "same"), link("3", "same")]);
  nodes.delete("2");
  await expect(editBookmark(bookmarks[1]!, { remove: true, copies: bookmarks })).rejects.toThrow(
    "No other reviewed copy",
  );
  expect([...nodes.keys()]).toEqual(["3"]);
});

it("Keep oldest must not delete the last copy after the reviewed keeper disappears", async () => {
  const { nodes, bookmarks, folders } = await seed([link("2", "same"), link("3", "same")]);
  const { keep, remove } = duplicateKeepIds(
    findDuplicateBookmarks(bookmarks).groups,
    "oldest",
    folders,
  );
  expect(keep.map((row) => row.id)).toEqual(["2"]);
  expect(remove.map((row) => row.id)).toEqual(["3"]);
  nodes.delete("2"); // Chrome Sync removes the reviewed keeper before the click.
  await expect(deleteDuplicates({ keep, remove })).rejects.toThrow();
  expect([...nodes.keys()]).toEqual(["3"]);
});

it("refuses a managed item before touching the first writable bookmark", async () => {
  const { nodes, bookmarks } = await seed([link("2"), { ...link("3"), unmodifiable: "managed" }]);
  await expect(bulkDeleteBookmarks(bookmarks)).rejects.toThrow();
  expect([...nodes.keys()]).toEqual(["2", "3"]);
  expect(await readBulkUndo()).toBeNull();
});

it("unavailable session storage must not lose a whole batch without Undo", async () => {
  const { nodes, bookmarks } = await seed([link("2"), link("3")], true);
  await expect(bulkDeleteBookmarks(bookmarks)).rejects.toThrow("session storage quota exceeded");
  expect([...nodes.keys()]).toEqual(["2", "3"]);
  expect(await readBulkUndo()).toBeNull();
});

it("refuses a keeper whose URL changed after the duplicate scan", async () => {
  const { nodes, bookmarks, folders } = await seed([link("2", "same"), link("3", "same")]);
  const plan = duplicateKeepIds(findDuplicateBookmarks(bookmarks).groups, "organized", folders);
  nodes.get(plan.keep[0]!.id)!.url = "https://example.test/replaced";
  await expect(deleteDuplicates(plan)).rejects.toThrow();
  expect(nodes.size).toBe(2);
  expect(await readBulkUndo()).toBeNull();
});

it("preserves only confirmed removals on failure part way through a batch", async () => {
  const { nodes, bookmarks, faults } = await seed([link("2"), link("3"), link("4")]);
  faults.removeId = "3";
  await expect(bulkDeleteBookmarks(bookmarks)).rejects.toThrow();
  expect([...nodes.keys()]).toEqual(["3", "4"]);
  expect((await readBulkUndo())?.map((b) => b.bookmarkId)).toEqual(["2"]);
  expect(await pendingDeletionParents()).toEqual(new Set(["1"]));
  await undoBulkDelete();
  expect([...nodes.values()].map((n) => n.title).sort()).toEqual([
    "Bookmark 2",
    "Bookmark 3",
    "Bookmark 4",
  ]);
  expect(await pendingDeletionParents()).toEqual(new Set());
});

it("keeps a previous Undo when the first removal fails", async () => {
  const { bookmarks, faults } = await seed([link("2"), link("3")]);
  await bulkDeleteBookmarks([bookmarks[0]!]);
  faults.removeId = "3";
  await expect(bulkDeleteBookmarks([bookmarks[1]!])).rejects.toThrow();
  expect((await readBulkUndo())?.map((b) => b.bookmarkId)).toEqual(["2"]);
});

it("restores in increasing original index order and retries without recreating earlier rows", async () => {
  const { bookmarks, faults, restored } = await seed([link("2"), link("3"), link("4")]);
  await bulkDeleteBookmarks([bookmarks[1]!, bookmarks[0]!]);
  faults.restoreTitle = "Bookmark 3";
  await expect(undoBulkDelete()).rejects.toThrow();
  expect(restored).toEqual(["Bookmark 2"]);
  faults.restoreTitle = "";
  expect(await undoBulkDelete()).toBe(true);
  expect(restored).toEqual(["Bookmark 2", "Bookmark 3"]);
  expect(await readBulkUndo()).toBeNull();
});

it("does not restore into a stale parent or consume its recovery information", async () => {
  const { bookmarks, removeParent, restored } = await seed([link("2")]);
  await bulkDeleteBookmarks(bookmarks);
  removeParent();
  await expect(undoBulkDelete()).rejects.toThrow();
  expect(restored).toEqual([]);
  expect(await readBulkUndo()).toHaveLength(1);
});

it("does not recreate a restored row if saving progress fails immediately after creation", async () => {
  const { bookmarks, faults, restored } = await seed([link("2")]);
  await bulkDeleteBookmarks(bookmarks);
  faults.restoring = true;
  await expect(undoBulkDelete()).rejects.toThrow();
  faults.restoring = false;
  faults.session = false;
  await undoBulkDelete();
  expect(restored).toEqual(["Bookmark 2"]);
});

it("refuses single duplicate removal before the first write if Undo cannot be saved", async () => {
  const { bookmarks, nodes } = await seed([link("2", "same"), link("3", "same")], true);
  await expect(editBookmark(bookmarks[1]!, { remove: true, copies: bookmarks })).rejects.toThrow();
  expect(nodes.size).toBe(2);
  expect(await readDeletedDuplicate()).toBeNull();
});

it("rechecks the keeper if it disappears while writing the deletion journal", async () => {
  const { bookmarks, nodes, folders, faults } = await seed([link("2", "same"), link("3", "same")]);
  const plan = duplicateKeepIds(findDuplicateBookmarks(bookmarks).groups, "oldest", folders);
  faults.keeperLoss = plan.keep[0]!.id;
  await expect(deleteDuplicates(plan)).rejects.toThrow("No other reviewed copy");
  expect([...nodes.keys()]).toEqual(["3"]);
  expect(await readBulkUndo()).toBeNull();
});

it("restores only missing original IDs if shrinking an interrupted batch also fails", async () => {
  const { bookmarks, nodes, restored, faults } = await seed([link("2"), link("3"), link("4")]);
  faults.removeId = "3";
  faults.failAfterRemoval = true;
  await expect(bulkDeleteBookmarks(bookmarks)).rejects.toThrow("quota");
  expect([...nodes.keys()]).toEqual(["3", "4"]);
  faults.session = false;
  await undoBulkDelete();
  expect(restored).toEqual(["Bookmark 2"]);
  expect(await readBulkUndo()).toBeNull();
});

it("a matching title and URL already present in the original folder must not absorb a restored copy", async () => {
  const { bookmarks, nodes, restored, faults } = await seed([
    link("2", "same"),
    { ...link("3", "same"), title: "Bookmark 2" },
  ]);
  await bulkDeleteBookmarks([bookmarks[1]!]);
  faults.restoring = true;
  await expect(undoBulkDelete()).rejects.toThrow();
  faults.session = false;
  faults.restoring = false;
  await undoBulkDelete();
  expect(restored).toEqual(["Bookmark 2"]);
  expect(nodes.size).toBe(2);
});
