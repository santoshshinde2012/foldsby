import { t } from "../../i18n";
import type { RecentSave } from "./session";

export const LIBRARY_PATH = "src/bookmarks-local/index.html";
export const showLibrary = () => chrome.tabs.create({ url: chrome.runtime.getURL(LIBRARY_PATH) });
export async function updateToolbar(saved: RecentSave | null) {
  const path = saved?.proposal?.path;
  const title = path ? [t("bookmarks_save_heading"), path].join(" · ") : t("bookmarks_local_title");
  await Promise.all([
    chrome.action.setPopup({ popup: path ? LIBRARY_PATH + "?review" : "" }),
    chrome.action.setBadgeText({ text: path ? "1" : "" }),
    chrome.action.setTitle({ title }),
  ]);
}
