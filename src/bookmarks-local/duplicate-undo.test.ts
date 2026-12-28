import { afterEach, expect, it, vi } from "vitest";
import {
  rememberDeletedDuplicate,
  snapshotBookmarkForUndo,
  undoDeletedDuplicate,
} from "./duplicate-undo";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("restores a deleted duplicate from session metadata", async () => {
  const session = new Map<string, unknown>();
  const create = vi.fn(async (details: chrome.bookmarks.CreateDetails) => details);
  vi.stubGlobal("chrome", {
    storage: {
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
      get: async () => [
        { id: "9", title: "Copy", url: "https://example.test/a", parentId: "1", index: 2 },
      ],
      create,
    },
  });
  const snapshot = await snapshotBookmarkForUndo("9");
  expect(snapshot).toEqual({
    title: "Copy",
    url: "https://example.test/a",
    parentId: "1",
    index: 2,
  });
  await rememberDeletedDuplicate(snapshot!);
  expect(await undoDeletedDuplicate()).toBe(true);
  expect(create).toHaveBeenCalledWith({
    parentId: "1",
    index: 2,
    title: "Copy",
    url: "https://example.test/a",
  });
});
