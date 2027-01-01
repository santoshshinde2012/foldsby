import { t } from "../i18n";
import { hasConsent } from "./consent";
import { folderShortcut, folderShortcuts } from "./folder-shortcuts";
import { showLibrary } from "./library-tab";

const selectionMenu = "foldsby-search-selection";

// Use callbacks for Chrome 116–122. Check lastError inside each callback.
function menuChange(run: (done: () => void) => void) {
  return new Promise<void>((resolve, reject) =>
    run(() => {
      if (chrome.runtime.lastError) reject(new Error("context menu"));
      else resolve();
    }),
  );
}

async function replaceMenus() {
  await menuChange((done) => chrome.contextMenus.removeAll(done));
  if (!(await hasConsent())) return;
  await menuChange((done) =>
    chrome.contextMenus.create(
      { id: selectionMenu, title: t("selection_search"), contexts: ["selection"] },
      done,
    ),
  );
  for (const item of folderShortcuts)
    await menuChange((done) =>
      chrome.contextMenus.create({ id: item.id, title: t(item.label), contexts: ["action"] }, done),
    );
}

export function registerContextMenus(
  openSearch: (query: string, windowId: number) => Promise<boolean>,
) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    // The side panel needs the original click gesture. No async work before it.
    if (info.menuItemId === selectionMenu) {
      if (tab && info.selectionText) void openSearch(info.selectionText, tab.windowId);
      return;
    }
    const item = folderShortcut(info.menuItemId);
    if (item)
      void hasConsent()
        .then((allowed) => (allowed ? showLibrary(undefined, item) : undefined))
        .catch(() => console.error("[BOOKMARKS_OPEN_FAILED]"));
  });
  let updating = Promise.resolve();
  return () => {
    updating = updating.then(replaceMenus).catch(() => console.error("[SELECTION_MENU_FAILED]"));
  };
}
