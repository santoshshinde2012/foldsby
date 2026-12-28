import { isSafeBookmarkUrl, searchBookmarks } from "../lib/bookmarks/search";
import { hasConsent } from "./consent";
import { showLibrary } from "./library-tab";
import { queryLibrary } from "./library-query";

const SUGGEST_LIMIT = 6;

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export async function suggestOmnibox(text: string): Promise<chrome.omnibox.SuggestResult[]> {
  if (!(await hasConsent())) return [];
  const data = await queryLibrary();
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

async function openUrl(
  url: string,
  disposition: `${chrome.omnibox.OnInputEnteredDisposition}` = "currentTab",
): Promise<void> {
  if (disposition === "currentTab") {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (active?.id !== undefined) {
      await chrome.tabs.update(active.id, { url });
      return;
    }
  }
  await chrome.tabs.create({
    url,
    active: disposition !== "newBackgroundTab",
  });
}

export async function openOmniboxResult(
  text: string,
  disposition: `${chrome.omnibox.OnInputEnteredDisposition}` = "newForegroundTab",
): Promise<void> {
  if (isSafeBookmarkUrl(text)) {
    await openUrl(text, disposition);
    return;
  }
  if (!(await hasConsent())) {
    await showLibrary();
    return;
  }
  const data = await queryLibrary();
  const match = searchBookmarks(data.bookmarks, text, { limit: 1 })[0]?.bm;
  if (match && isSafeBookmarkUrl(match.url)) {
    await openUrl(match.url, disposition);
    return;
  }
  await showLibrary();
}

export function registerOmnibox(): void {
  chrome.omnibox.onInputChanged.addListener((text, suggest) => {
    void suggestOmnibox(text).then(suggest, () => suggest([]));
  });
  chrome.omnibox.onInputEntered.addListener((text, disposition) => {
    void openOmniboxResult(text, disposition).catch((error: unknown) =>
      console.error("[BOOKMARKS_OMNIBOX_FAILED]", error),
    );
  });
}

export { escapeXml };
