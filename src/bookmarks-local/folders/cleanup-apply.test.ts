import { afterEach, expect, it, vi } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { CONSENT_KEY } from "../consent";
import { applyCleanup } from "./cleanup-apply";
import { invertCleanup } from "./cleanup-undo";
import type { CleanupReceipt } from "./cleanup-receipt";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("recreates nested empty folders parent-first and clamps restore indexes", async () => {
  const created: chrome.bookmarks.CreateDetails[] = [];
  vi.stubGlobal("chrome", {
    bookmarks: {
      getChildren: async (id: string) => (id === "parent" ? [{ id: "only" }] : []),
      create: async (details: chrome.bookmarks.CreateDetails) => {
        created.push(details);
        return { id: details.title === "Parent" ? "new-parent" : "new-child", ...details };
      },
      move: vi.fn(),
      remove: vi.fn(),
    },
  });
  const receipt: CleanupReceipt = {
    token: "sample",
    created: [],
    moved: [],
    removed: [
      { id: "child", title: "Child", parentId: "parent-old", index: 0 },
      { id: "parent-old", title: "Parent", parentId: "parent", index: 9 },
    ],
  };
  await invertCleanup(receipt);
  expect(created.map((row) => row.title)).toEqual(["Parent", "Child"]);
  expect(created[0]?.index).toBe(1);
  expect(created[1]?.parentId).toBe("new-parent");
});

function nestedRemovals() {
  const old = { id: "old", title: "Old", parentId: "user", syncing: false };
  const other = { ...old, id: "other", title: "Other" };
  const kept = { ...old, id: "kept", title: "Inbox" };
  const user = {
    id: "user",
    title: "Projects",
    parentId: "bar",
    syncing: false,
    children: [old, other, kept],
  };
  const tree = [{ id: "bar", title: "Bar", parentId: "0", syncing: false, children: [user] }];
  const review = { ...projectTree(tree), contexts: new Map<string, string>() };
  // getTree returns the reviewed state, then get / getChildren see live changes.
  const siblings = [...user.children];
  const remove = vi.fn(async (id: string) => {
    siblings.splice(
      siblings.findIndex((child) => child.id === id),
      1,
    );
  });
  const create = vi.fn(async (details: chrome.bookmarks.CreateDetails) => ({
    ...old,
    ...details,
    id: "restored",
  }));
  vi.stubGlobal("navigator", {
    locks: {
      request: (
        _name: string,
        call: object | (() => Promise<unknown>),
        callback?: (lock: object) => Promise<unknown>,
      ) => (typeof call === "function" ? call() : callback!({})),
    },
  });
  vi.stubGlobal("chrome", {
    bookmarks: {
      getTree: async () => tree,
      get: async (id: string) => siblings.filter((child) => child.id === id),
      getChildren: async (id: string) => (id === "user" ? siblings : []),
      create,
      remove,
    },
    storage: {
      local: { get: async () => ({ [CONSENT_KEY]: true }) },
      session: { get: async () => ({}), set: vi.fn() },
    },
  });
  const operations = [old, other].map(({ id }) => ({ type: "remove" as const, id }));
  return { siblings, remove, create, run: () => applyCleanup(operations, review) };
}

it("stops a nested removal when its protected sibling disappears during a batch", async () => {
  const { siblings, remove, create, run } = nestedRemovals();
  remove.mockImplementationOnce(async () => {
    siblings.shift(); // Our first removal succeeded.
    siblings.pop(); // Another writer removed Inbox before the second removal.
  });
  await expect(run()).rejects.toThrow("stale");
  expect(remove).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ title: "Old", parentId: "user" }));
});

it("detects a same-count sibling substitution before making a removal", async () => {
  const { siblings, remove, run } = nestedRemovals();
  siblings[2] = { ...siblings[2]!, id: "replacement" };
  await expect(run()).rejects.toThrow("stale");
  expect(remove).not.toHaveBeenCalled();
});

it("allows the approved batch to remove two siblings under the same parent", async () => {
  const { siblings, run } = nestedRemovals();
  const receipt = await run();
  expect(receipt.removed.map(({ id }) => id)).toEqual(["old", "other"]);
  expect(siblings.map(({ id }) => id)).toEqual(["kept"]);
});
