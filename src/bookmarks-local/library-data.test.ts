import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
});
import { loadLibrary } from "./library-data";

it("joins tags and metadata by bookmark id without scanning the whole library per row", async () => {
  const bookmarks = Array.from({ length: 200 }, (_, index) => ({
    id: String(index + 10),
    title: `Page ${index}`,
    url: `https://example.test/${index}`,
    parentId: "1",
  }));
  const tree = [
    {
      id: "0",
      title: "",
      children: [
        {
          id: "1",
          title: "Bar",
          parentId: "0",
          children: bookmarks,
        },
      ],
    },
  ];
  const tags = bookmarks.map((bookmark) => ({
    bookmarkId: bookmark.id,
    url: bookmark.url,
    tags: ["alpha"],
  }));
  const metadata = bookmarks.map((bookmark) => ({
    bookmarkId: bookmark.id,
    url: bookmark.url,
    description: "flora",
    ogDescription: "",
    keywords: "",
    capturedAt: 1,
  }));
  const store = new Map<string, unknown>([
    ["foldsby.consent.v1", true],
    ["bookmarks.tags", tags],
    ["bookmarks.pageMetadata", metadata],
  ]);
  vi.stubGlobal("navigator", {
    locks: { request: async (_name: string, fn: () => Promise<unknown>) => fn() },
  });
  globalThis.chrome = {
    bookmarks: { getTree: async () => tree },
    storage: {
      local: {
        get: async (key: string) => ({ [key]: store.get(key) }),
      },
    },
  } as unknown as typeof chrome;
  const started = performance.now();
  const library = await loadLibrary();
  expect(performance.now() - started).toBeLessThan(250);
  expect(library.bookmarks[0]?.tags).toEqual(["alpha"]);
  expect(library.bookmarks[0]?.pageMeta).toContain("flora");
  // Coalesced native events should not interrupt a review of the same tree.
  expect(await loadLibrary(library)).toBe(library);
  bookmarks[0]!.title = "Recently edited";
  expect((await loadLibrary(library)).bookmarks[0]?.title).toBe("Recently edited");
  bookmarks[0]!.title = "Page 0";
  Object.assign(bookmarks[0]!, { unmodifiable: "managed" });
  expect((await loadLibrary(library)).bookmarks[0]?.unmodifiable).toBe("managed");
  Object.assign(tree[0]!.children[0]!, { unmodifiable: "managed" });
  expect((await loadLibrary(library)).folders[0]?.unmodifiable).toBe("managed");
});
