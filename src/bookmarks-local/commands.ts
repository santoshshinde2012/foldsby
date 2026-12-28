import { showLibrary } from "./library-tab";

export const OPEN_LIBRARY_COMMAND = "open-library";
export const OPEN_SIDE_PANEL_COMMAND = "open-side-panel";

export async function openSidePanel(tab?: chrome.tabs.Tab): Promise<void> {
  const windowId = tab?.windowId ?? (await chrome.windows.getLastFocused()).id;
  if (windowId === undefined) return;
  await chrome.sidePanel.open({ windowId });
}

export function registerCommands(): void {
  chrome.commands.onCommand.addListener((command, tab) => {
    if (command === OPEN_LIBRARY_COMMAND) {
      void showLibrary().catch((error: unknown) => console.error("[BOOKMARKS_OPEN_FAILED]", error));
      return;
    }
    if (command === OPEN_SIDE_PANEL_COMMAND) {
      void openSidePanel(tab).catch((error: unknown) =>
        console.error("[BOOKMARKS_SIDEPANEL_FAILED]", error),
      );
    }
  });
}
