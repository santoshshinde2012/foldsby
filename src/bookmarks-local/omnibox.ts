import { getManagerData } from "../lib/bookmarks/manager";
import { isSafeBookmarkUrl, searchBookmarks } from "../lib/bookmarks/search";
import { hasConsent } from "./consent";
import { showLibrary } from "./library-tab";

const SUGGEST_LIMIT = 6;

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function suggestOmnibox(text: string): Promise<chrome.omnibox.SuggestResult[]> {
  if (!(await hasConsent())) return [];
  const data = await getManagerData();
  return searchBookmarks(data.bookmarks, text, { limit: SUGGEST_LIMIT }).flatMap(({ bm }) =>
    isSafeBookmarkUrl(bm.url)
      ? [
          {
            content: bm.url,
            description: `${escapeXml(bm.title || bm.host || bm.url)} <dim>${escapeXml(bm.folderPath)}</dim>`,
          },
        ]
      : [],
  );
}

export async function openOmniboxResult(text: string): Promise<void> {
  if (isSafeBookmarkUrl(text)) {
    await chrome.tabs.create({ url: text });
    return;
  }
  if (!(await hasConsent())) {
    await showLibrary();
    return;
  }
  const data = await getManagerData();
  const match = searchBookmarks(data.bookmarks, text, { limit: 1 })[0]?.bm;
  if (match && isSafeBookmarkUrl(match.url)) {
    await chrome.tabs.create({ url: match.url });
    return;
  }
  await showLibrary();
}

export function registerOmnibox(): void {
  chrome.omnibox.onInputChanged.addListener((text, suggest) => {
    void suggestOmnibox(text).then(suggest, () => suggest([]));
  });
  chrome.omnibox.onInputEntered.addListener((text) => {
    void openOmniboxResult(text).catch((error: unknown) =>
      console.error("[BOOKMARKS_OMNIBOX_FAILED]", error),
    );
  });
}
