import { afterEach, expect, it, vi } from "vitest";
import { getManagerData } from "../lib/bookmarks/manager";
import { editBookmark } from "./mutations";
import {
  pendingDeletionParents,
  readDeletedDuplicate,
  undoDeletedDuplicate,
} from "./duplicate-undo";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubChrome(url: string, index = 2) {
  const nodes = new Map([
    ["8", { id: "8", title: "Original", url, parentId: "1", index: 0 }],
    ["7", { id: "7", title: "Unrelated", url: "https://other.test", parentId: "1", index: 1 }],
    ["9", { id: "9", title: "Copy", url, parentId: "1", index }],
  ]);
  const fail = { read: false, tags: false };
  const session = new Map<string, unknown>();
  const local = new Map<string, unknown>([
    ["bookmarks.knowledge", [{ bookmarkId: "9", url, note: "saved because" }]],
    ["bookmarks.tags", [{ bookmarkId: "9", url, tags: ["keep"] }]],
  ]);
  if (url.length > 2048) local.clear();
  const create = vi.fn(async (details: chrome.bookmarks.CreateDetails) => {
    const node = {
      id: "99",
      title: details.title!,
      url: details.url!,
      parentId: details.parentId!,
      index: details.index!,
    };
    nodes.set(node.id, node);
    return node;
  });
  vi.stubGlobal("navigator", {
    locks: {
      request: async (_name: string, ...args: unknown[]) =>
        (args.at(-1) as (lock: object) => Promise<unknown>)({}),
    },
  });
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: async (key: string) => {
          if (fail.read) throw new Error("Private storage unavailable");
          return { [key]: local.get(key) };
        },
        set: async (entries: Record<string, unknown>) => {
          if (fail.tags && "bookmarks.tags" in entries) throw new Error("Tags unavailable");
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
      get: async (id: string) => (nodes.has(id) ? [nodes.get(id)] : []),
      getTree: async () => [
        {
          id: "0",
          title: "",
          children: [{ id: "1", title: "Bar", parentId: "0", children: [...nodes.values()] }],
        },
      ],
      getChildren: async () => [...nodes.values()],
      remove: async (id: string) => {
        nodes.delete(id);
      },
      create,
    },
  });
  async function remove() {
    const { bookmarks } = await getManagerData();
    return editBookmark(
      bookmarks.find((row) => row.id === "9")!,
      { remove: true, copies: bookmarks },
    );
  }
  return { create, local, nodes, remove, fail };
}

it("restores a deleted duplicate from session metadata", async () => {
  const { create, local, remove } = stubChrome("https://example.test/a");
  await remove();
  const snapshot = await readDeletedDuplicate();
  expect(snapshot).toMatchObject({
    title: "Copy",
    url: "https://example.test/a",
    parentId: "1",
    index: 2,
    note: "saved because",
    tags: ["keep"],
  });
  expect(await pendingDeletionParents()).toEqual(new Set(["1"]));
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
  const { create, remove } = stubChrome(url, 8);
  await remove();
  const snapshot = await readDeletedDuplicate();
  expect(snapshot?.url).toBe(url);
  expect(await pendingDeletionParents()).toEqual(new Set(["1"]));
  expect(await undoDeletedDuplicate()).toBe(true);
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      url,
      index: 2,
    }),
  );
});

it("does not delete when bookmark metadata cannot be read", async () => {
  const { remove, fail, nodes } = stubChrome("https://example.test/check");
  fail.read = true;
  await expect(remove()).rejects.toThrow();
  expect(nodes.has("9")).toBe(true);
  expect(await readDeletedDuplicate()).toBeNull();
});

it("retains the native restore ID while retrying private data", async () => {
  const { remove, fail, create, local } = stubChrome("https://example.test/recover");
  await remove();
  fail.tags = true;
  await expect(undoDeletedDuplicate()).rejects.toThrow();
  expect(await readDeletedDuplicate()).not.toBeNull();
  fail.tags = false;
  await undoDeletedDuplicate();
  expect(create).toHaveBeenCalledOnce();
  expect(local.get("bookmarks.tags")).toEqual(
    expect.arrayContaining([expect.objectContaining({ bookmarkId: "99", tags: ["keep"] })]),
  );
  expect(await readDeletedDuplicate()).toBeNull();
});
