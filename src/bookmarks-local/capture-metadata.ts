import { eligibleSaveUrl } from "./suggestions/eligibility";
import { hasSiteAccess } from "../lib/bookmarks/site-access";
import {
  clipMetadataField,
  metadataCaptureEnabled,
  savePageMetadata,
  type CapturedPageMetadata,
} from "../lib/bookmarks/page-metadata";

/** Isolated-world reader. Only declared description and keyword tags are read. */
export function readDeclaredPageMetadata(): CapturedPageMetadata {
  const content = (selector: string) =>
    document.querySelector(selector)?.getAttribute("content") ?? "";
  return {
    description: content('meta[name="description"]'),
    ogDescription: content('meta[property="og:description"]'),
    keywords: content('meta[name="keywords"]'),
  };
}

export async function captureSavedPageMetadata(bookmarkId: string, url: string): Promise<void> {
  if (!(await metadataCaptureEnabled()) || !eligibleSaveUrl(url) || !(await hasSiteAccess()))
    return;
  let tab: chrome.tabs.Tab | undefined;
  try {
    [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  } catch {
    return;
  }
  if (!tab?.id || tab.url !== url || tab.incognito || tab.pendingUrl) return;
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [0] },
      world: "ISOLATED",
      func: readDeclaredPageMetadata,
    });
    const captured = result?.result;
    if (!captured) return;
    await savePageMetadata(bookmarkId, url, {
      description: clipMetadataField(captured.description),
      ogDescription: clipMetadataField(captured.ogDescription),
      keywords: clipMetadataField(captured.keywords),
    });
  } catch {
    // Missing host access or a navigated tab must not block the save review.
  }
}
