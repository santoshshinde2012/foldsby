export const LIBRARY_PATH = "src/bookmarks-local/index.html";
export const LIBRARY_TAB_KEY = "bookmarks.libraryTabId";

export interface LibraryTabHost {
  readTabId(): Promise<number | undefined>;
  writeTabId(id: number): Promise<void>;
  getTab(id: number): Promise<
    | {
        id?: number | undefined;
        windowId?: number | undefined;
        url?: string | undefined;
      }
    | undefined
  >;
  focusTab(id: number, windowId?: number): Promise<void>;
  createTab(url: string): Promise<{ id?: number | undefined }>;
  libraryUrl(): string;
}

export function chromeLibraryTabHost(): LibraryTabHost {
  return {
    async readTabId() {
      const value = (await chrome.storage.session.get(LIBRARY_TAB_KEY))[LIBRARY_TAB_KEY];
      return typeof value === "number" ? value : undefined;
    },
    async writeTabId(id) {
      await chrome.storage.session.set({ [LIBRARY_TAB_KEY]: id });
    },
    async getTab(id) {
      try {
        return await chrome.tabs.get(id);
      } catch {
        return undefined;
      }
    },
    async focusTab(id, windowId) {
      await chrome.tabs.update(id, { active: true });
      if (windowId !== undefined) {
        try {
          await chrome.windows.update(windowId, { focused: true });
        } catch {
          // Focusing the tab is enough when the window cannot be raised.
        }
      }
    },
    createTab(url) {
      return chrome.tabs.create({ url });
    },
    libraryUrl() {
      return chrome.runtime.getURL(LIBRARY_PATH);
    },
  };
}

function isLibraryTab(url: string | undefined, libraryUrl: string): boolean {
  return typeof url === "string" && url.startsWith(libraryUrl);
}

/** Reuse one library tab for the current browser session. */
export async function showLibrary(host: LibraryTabHost = chromeLibraryTabHost()): Promise<void> {
  const existing = await host.readTabId();
  if (existing !== undefined) {
    const tab = await host.getTab(existing);
    if (tab?.id !== undefined && isLibraryTab(tab.url, host.libraryUrl())) {
      await host.focusTab(tab.id, tab.windowId);
      return;
    }
  }
  const created = await host.createTab(host.libraryUrl());
  if (created.id !== undefined) await host.writeTabId(created.id);
}
