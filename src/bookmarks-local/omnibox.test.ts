import { afterEach, expect, it, vi } from "vitest";
import { openOmniboxResult, suggestOmnibox } from "./omnibox";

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

afterEach(() => {
  vi.unstubAllGlobals();
});

it("suggests matching bookmarks for the omnibox", async () => {
  vi.stubGlobal("chrome", {
    storage: { local: { get: async () => ({ "foldsby.consent.v1": true }) } },
    bookmarks: { getTree: async () => tree },
  });
  const suggestions = await suggestOmnibox("react");
  expect(suggestions[0]?.content).toBe("https://react.dev/hooks");
});

it("returns no suggestions before consent or for an empty library", async () => {
  vi.stubGlobal("chrome", {
    storage: { local: { get: async () => ({}) } },
    bookmarks: { getTree: async () => tree },
  });
  expect(await suggestOmnibox("react")).toEqual([]);
});

it("opens a selected omnibox URL", async () => {
  const create = vi.fn(async () => ({}));
  vi.stubGlobal("chrome", { tabs: { create } });
  await openOmniboxResult("https://react.dev/hooks");
  expect(create).toHaveBeenCalledWith({ url: "https://react.dev/hooks" });
});
