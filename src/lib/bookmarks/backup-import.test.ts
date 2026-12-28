import { afterEach, expect, it, vi } from "vitest";
import { importBackup } from "./backup";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("imports a backup even when the pre-import snapshot cannot be read", async () => {
  const local = new Map<string, unknown>();
  vi.stubGlobal("navigator", {
    locks: {
      request: async (
        _name: string,
        optionsOrFn: unknown,
        maybeFn?: (lock: object) => Promise<unknown>,
      ) => {
        const fn = typeof optionsOrFn === "function" ? optionsOrFn : maybeFn!;
        return fn({ name: _name });
      },
    },
  });
  vi.stubGlobal("chrome", {
    bookmarks: {
      getTree: async () => [
        {
          id: "0",
          title: "",
          children: [
            {
              id: "1",
              title: "Bar",
              parentId: "0",
              children: [
                {
                  id: "2",
                  title: "Travel",
                  parentId: "1",
                  children: [
                    {
                      id: "3",
                      title: "Coast",
                      url: "https://example.test/coast",
                      parentId: "2",
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    storage: {
      local: {
        get: async (key: string) => {
          if (key === "bookmarks.knowledge") throw new Error("key missing");
          return { [key]: local.get(key) };
        },
        set: async (entries: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(entries)) local.set(key, value);
        },
      },
    },
  });
  const imported = await importBackup({
    version: 1,
    exportedAt: 1,
    notes: [{ bookmarkId: "old", url: "https://example.test/coast", note: "pack" }],
    contexts: [{ folderId: "gone", context: "summer routes", folderPath: "Bar / Travel" }],
    rules: [],
    tags: [],
    metadata: [],
  });
  expect(imported.notes[0]).toMatchObject({ bookmarkId: "3", note: "pack" });
  expect(imported.contexts[0]).toMatchObject({ folderId: "2" });
});
