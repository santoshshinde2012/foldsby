import { expect, it, vi } from "vitest";
import { showLibrary, type LibraryTabHost } from "./library-tab";

function host(overrides: Partial<LibraryTabHost> = {}): LibraryTabHost {
  return {
    readTabId: vi.fn(async () => undefined),
    writeTabId: vi.fn(async () => undefined),
    getTab: vi.fn(async () => undefined),
    focusTab: vi.fn(async () => undefined),
    createTab: vi.fn(async () => ({ id: 9 })),
    libraryUrl: () => "chrome-extension://local/src/bookmarks-local/index.html",
    ...overrides,
  };
}

it("opens a library tab and remembers its id", async () => {
  const api = host();
  await showLibrary(api);
  expect(api.createTab).toHaveBeenCalledOnce();
  expect(api.writeTabId).toHaveBeenCalledWith(9);
});

it("focuses the existing library tab instead of opening another", async () => {
  const api = host({
    readTabId: vi.fn(async () => 4),
    getTab: vi.fn(async () => ({
      id: 4,
      windowId: 2,
      url: "chrome-extension://local/src/bookmarks-local/index.html",
    })),
  });
  await showLibrary(api);
  expect(api.focusTab).toHaveBeenCalledWith(4, 2);
  expect(api.createTab).not.toHaveBeenCalled();
});

it("does not reuse a remembered tab that navigated away from the library", async () => {
  const api = host({
    readTabId: vi.fn(async () => 4),
    getTab: vi.fn(async () => ({ id: 4, windowId: 2, url: "https://example.test/" })),
  });
  await showLibrary(api);
  expect(api.focusTab).not.toHaveBeenCalled();
  expect(api.createTab).toHaveBeenCalledOnce();
});

it("opens a new tab when the remembered library tab is gone", async () => {
  const api = host({
    readTabId: vi.fn(async () => 4),
    getTab: vi.fn(async () => undefined),
  });
  await showLibrary(api);
  expect(api.createTab).toHaveBeenCalledOnce();
});

it.each(["?review", ".backup", "/other"])(
  "never replaces a different document sharing the library prefix %s",
  async (suffix) => {
    const api = host({
      readTabId: async () => 4,
      getTab: async () => ({
        id: 4,
        url: "chrome-extension://local/src/bookmarks-local/index.html" + suffix,
      }),
    });
    await showLibrary(api);
    expect(api.focusTab).not.toHaveBeenCalled();
    expect(api.createTab).toHaveBeenCalledOnce();
  },
);
