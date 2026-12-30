import { isSafeBookmarkUrl, type ManagerBookmark } from "../lib/bookmarks/search";
import { hasConsent } from "./consent";
import { showLibrary } from "./library-tab";

export type Destination = Pick<ManagerBookmark, "id" | "url">;
export type Disposition = `${chrome.omnibox.OnInputEnteredDisposition}`;
export type PanelSearch = (query: string, windowId: number) => Promise<boolean>;

// Only a fresh native ID/URL pair can become a navigation target. Chrome
// sync may have changed it without invalidating the cached rankings yet.
async function stillSaved({ id, url }: Destination): Promise<boolean> {
  if (!isSafeBookmarkUrl(url)) return false;
  try {
    const [node] = await chrome.bookmarks.get(id);
    return node?.id === id && node.url === url;
  } catch {
    return false; // get() rejects when the bookmark no longer exists.
  }
}

export async function visitBookmark(
  bookmark: Destination,
  disposition: Disposition,
): Promise<boolean> {
  const active =
    disposition === "currentTab"
      ? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]
      : undefined;
  if (!(await hasConsent()) || !(await stillSaved(bookmark))) return false;
  if (active?.id !== undefined) await chrome.tabs.update(active.id, { url: bookmark.url });
  else await chrome.tabs.create({ url: bookmark.url, active: disposition !== "newBackgroundTab" });
  return true;
}

export async function reviewQuery(text: string, openSearch?: PanelSearch, windowId?: number) {
  // Use the keyword session's window while the gesture is still active.
  // Before setup and when Chrome cannot open a panel, use the normal entry.
  if (text && openSearch && windowId !== undefined && (await openSearch(text, windowId))) return;
  await showLibrary();
}
