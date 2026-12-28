import { afterEach, expect, it, vi } from "vitest";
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
