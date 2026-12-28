import { afterEach, expect, it, vi } from "vitest";
import {
  rememberDeletedDuplicate,
  snapshotBookmarkForUndo,
  undoDeletedDuplicate,
} from "./duplicate-undo";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubChrome(url: string, index = 2) {
  const session = new Map<string, unknown>();
  const local = new Map<string, unknown>([
    ["bookmarks.knowledge", [{ bookmarkId: "9", url, note: "saved because" }]],
    ["bookmarks.tags", [{ bookmarkId: "9", url, tags: ["keep"] }]],
  ]);
  const create = vi.fn(async (details: chrome.bookmarks.CreateDetails) => ({
    id: "99",
    ...details,
  }));
  vi.stubGlobal("navigator", {
    locks: { request: async (_name: string, fn: () => Promise<unknown>) => fn() },
  });
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: async (key: string) => ({ [key]: local.get(key) }),
        set: async (entries: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(entries)) local.set(key, value);
        },
      },
      session: {
        get: async (key: string) => ({ [key]: session.get(key) }),
        set: async (entries: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(entries)) session.set(key, value);
        },
        remove: async (key: string) => {
          session.delete(key);
        },
      },
    },
    bookmarks: {
      get: async () => [{ id: "9", title: "Copy", url, parentId: "1", index }],
      getTree: async () => [
        {
          id: "0",
          title: "",
          children: [
            {
              id: "1",
              title: "Bar",
              parentId: "0",
              children: [{ id: "99", title: "Copy", url, parentId: "1", index: 0 }],
            },
          ],
        },
      ],
      getChildren: async () => [{ id: "a" }, { id: "b" }],
      create,
    },
  });
  return { create, local };
}

it("restores a deleted duplicate from session metadata", async () => {
  const { create, local } = stubChrome("https://example.test/a");
  const snapshot = await snapshotBookmarkForUndo("9");
  expect(snapshot).toMatchObject({
    title: "Copy",
    url: "https://example.test/a",
    parentId: "1",
    index: 2,
    note: "saved because",
    tags: ["keep"],
  });
  await rememberDeletedDuplicate(snapshot!);
  expect(await undoDeletedDuplicate()).toBe(true);
  expect(create).toHaveBeenCalledWith({
    parentId: "1",
    index: 2,
    title: "Copy",
    url: "https://example.test/a",
  });
  expect(local.get("bookmarks.knowledge")).toEqual(
    expect.arrayContaining([expect.objectContaining({ bookmarkId: "99", note: "saved because" })]),
  );
});

it("keeps a long URL, clamps restore index, and still snapshots the bookmark", async () => {
  const url = "https://example.test/" + "a".repeat(2100);
  const { create } = stubChrome(url, 8);
  const snapshot = await snapshotBookmarkForUndo("9");
  expect(snapshot?.url).toBe(url);
  await rememberDeletedDuplicate(snapshot!);
  expect(await undoDeletedDuplicate()).toBe(true);
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      url,
      index: 2,
    }),
  );
});
