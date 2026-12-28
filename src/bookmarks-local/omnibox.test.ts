import { afterEach, expect, it, vi } from "vitest";
import { escapeXml, openOmniboxResult, suggestOmnibox } from "./omnibox";

const tree = [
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
            title: "React hooks",
            url: "https://react.dev/hooks",
            parentId: "1",
          },
        ],
      },
    ],
  },
];

function stubLibrary(consented: boolean) {
  const store = new Map<string, unknown>([
    ["foldsby.consent.v1", consented],
    [
      "bookmarks.knowledge",
      [{ bookmarkId: "2", url: "https://react.dev/hooks", note: "hooks notebook" }],
    ],
    ["bookmarks.tags", [{ bookmarkId: "2", url: "https://react.dev/hooks", tags: ["frontend"] }]],
  ]);
  vi.stubGlobal("navigator", {
    locks: { request: async (_name: string, fn: () => Promise<unknown>) => fn() },
  });
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: async (key: string) => ({ [key]: store.get(key) }),
      },
    },
    bookmarks: { getTree: async () => tree },
    runtime: { getURL: (path: string) => "chrome-extension://local/" + path },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("suggests matching bookmarks for the omnibox", async () => {
  stubLibrary(true);
  const suggestions = await suggestOmnibox("react");
  expect(suggestions[0]?.content).toBe("https://react.dev/hooks");
});

it("searches notes and tags through the cached library query", async () => {
  stubLibrary(true);
  expect((await suggestOmnibox("notebook"))[0]?.content).toBe("https://react.dev/hooks");
  expect((await suggestOmnibox("frontend"))[0]?.content).toBe("https://react.dev/hooks");
});

it("escapes apostrophes in omnibox descriptions", () => {
  expect(escapeXml("O'Reilly")).toBe("O&apos;Reilly");
});

it("returns no suggestions before consent or for an empty library", async () => {
  stubLibrary(false);
  expect(await suggestOmnibox("react")).toEqual([]);
});

it("opens a selected omnibox URL in a new foreground tab by default", async () => {
  const create = vi.fn(async () => ({}));
  vi.stubGlobal("chrome", { tabs: { create, query: async () => [], update: vi.fn() } });
  await openOmniboxResult("https://react.dev/hooks");
  expect(create).toHaveBeenCalledWith({ url: "https://react.dev/hooks", active: true });
});

it("respects omnibox disposition", async () => {
  const create = vi.fn(async () => ({}));
  const update = vi.fn(async () => ({}));
  vi.stubGlobal("chrome", {
    tabs: {
      create,
      update,
      query: async () => [{ id: 7 }],
    },
  });
  await openOmniboxResult("https://react.dev/hooks", "currentTab");
  expect(update).toHaveBeenCalledWith(7, { url: "https://react.dev/hooks" });
  await openOmniboxResult("https://react.dev/hooks", "newBackgroundTab");
  expect(create).toHaveBeenCalledWith({ url: "https://react.dev/hooks", active: false });
});
