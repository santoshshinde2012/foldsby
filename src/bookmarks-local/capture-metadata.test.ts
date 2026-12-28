import { afterEach, expect, it, vi } from "vitest";
import { captureSavedPageMetadata } from "./capture-metadata";
import { METADATA_KEY } from "../lib/bookmarks/page-metadata";
import { CONSENT_KEY } from "./consent";
import { writeCollection } from "../lib/bookmarks/private-collections";

vi.mock("../lib/bookmarks/private-collections", () => ({
  readCollection: vi.fn(async () => []),
  writeCollection: vi.fn(),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const url = "https://example.test/article";
function page(change: () => void) {
  const querySelector = vi.fn(() => ({ getAttribute: () => "Description" }));
  vi.stubGlobal("document", { visibilityState: "visible", querySelector, URL: url });
  vi.stubGlobal("location", { href: url });
  const settings: Record<string, boolean> = { [METADATA_KEY]: true, [CONSENT_KEY]: true };
  const tab = { id: 5, url };
  const bm = { id: "1", url };
  const permissions = { contains: vi.fn(async () => true) };
  const executeScript = vi.fn(
    async ({ func, args }: { func: (arg?: string) => unknown; args?: string[] }) => {
      const result = func(args?.[0]);
      change();
      return [{ result }];
    },
  );
  vi.stubGlobal("chrome", {
    storage: { local: { get: async () => settings } },
    permissions,
    tabs: { query: async () => [tab] },
    scripting: { executeScript },
    bookmarks: { get: async () => [bm] },
  });
  return { querySelector, settings, tab, bm, permissions, executeScript };
}
it("captures only declared metadata for the saved visible document", async () => {
  const { querySelector } = page(() => {});
  await captureSavedPageMetadata("1", url);
  expect(querySelector).toHaveBeenCalledTimes(3);
  expect(writeCollection).toHaveBeenCalledOnce();
});
it.each(["navigated", "hidden"])("skips a %s document before reading any tags", async (mode) => {
  const { querySelector } = page(() => {});
  if (mode === "navigated") vi.stubGlobal("location", { href: url + "-other" });
  else Object.defineProperty(document, "visibilityState", { value: "hidden" });
  await captureSavedPageMetadata("1", url);
  expect(querySelector).not.toHaveBeenCalled();
  expect(writeCollection).not.toHaveBeenCalled();
});
it.each(["metadata", "consent", "bookmark", "permission", "tab"])(
  "discards a stale capture after a %s change",
  async (mode) => {
    const state = page(() => {
      if (mode === "permission") state.permissions.contains.mockResolvedValue(false);
      else if (mode === "bookmark") state.bm.url = url + "-different";
      else if (mode === "tab") state.tab.url = url + "-different";
      else state.settings[mode === "metadata" ? METADATA_KEY : CONSENT_KEY] = false;
    });
    await captureSavedPageMetadata("1", url);
    expect(state.executeScript).toHaveBeenCalledOnce();
    expect(writeCollection).not.toHaveBeenCalled();
  },
);
it("rechecks consent after waiting for another private write", async () => {
  const state = page(() => {});
  vi.stubGlobal("navigator", {
    locks: {
      request: async (_name: string, action: () => Promise<void>) => {
        state.settings[CONSENT_KEY] = false;
        await action();
      },
    },
  });
  await captureSavedPageMetadata("1", url);
  expect(writeCollection).not.toHaveBeenCalled();
});
