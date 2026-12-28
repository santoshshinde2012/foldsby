import { showLibrary } from "./library-tab";

export const OPEN_LIBRARY_COMMAND = "open-library";
export const OPEN_SIDE_PANEL_COMMAND = "open-side-panel";

export async function openSidePanel(): Promise<void> {
  const current = await chrome.windows.getLastFocused();
  if (current.id === undefined) return;
  await chrome.sidePanel.open({ windowId: current.id });
}

export function registerCommands(): void {
  chrome.commands.onCommand.addListener((command) => {
    if (command === OPEN_LIBRARY_COMMAND) {
      void showLibrary().catch((error: unknown) => console.error("[BOOKMARKS_OPEN_FAILED]", error));
      return;
    }
    if (command === OPEN_SIDE_PANEL_COMMAND) {
      void openSidePanel().catch((error: unknown) =>
        console.error("[BOOKMARKS_SIDEPANEL_FAILED]", error),
      );
    }
  });
}
