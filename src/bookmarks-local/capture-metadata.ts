import { hasConsent } from "./consent";
import { eligibleSaveUrl } from "./suggestions/eligibility";
import { hasSiteAccess } from "../lib/bookmarks/site-access";
import {
  clipMetadataField,
  metadataCaptureEnabled,
  savePageMetadata,
  type CapturedPageMetadata,
} from "../lib/bookmarks/page-metadata";

/** Isolated-world reader. Only declared description and keyword tags are read. */
export function readDeclaredPageMetadata(expectedUrl: string): CapturedPageMetadata | null {
  // A tab can navigate between query and injection, including via history.pushState.
  // This function is serialized by Chrome and must have no external dependencies.
  if (location.href !== expectedUrl || document.visibilityState !== "visible") return null;
  const content = (selector: string) =>
    document.querySelector(selector)?.getAttribute("content") ?? "";
  return {
    description: content('meta[name="description"]'),
    ogDescription: content('meta[property="og:description"]'),
    keywords: content('meta[name="keywords"]'),
  };
}

async function activePage(url: string) {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab?.url === url && !tab.incognito && !tab.pendingUrl ? tab.id : undefined;
}

async function allowed() {
  return (await metadataCaptureEnabled()) && (await hasConsent()) && (await hasSiteAccess());
}

export async function captureSavedPageMetadata(bookmarkId: string, url: string): Promise<void> {
  try {
    if (!eligibleSaveUrl(url) || !(await allowed())) return;
    const tabId = await activePage(url);
    if (tabId === undefined) return;
    const [result] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      world: "ISOLATED",
      func: readDeclaredPageMetadata,
      args: [url],
    });
    const captured = result?.result;
    if (!captured) return;
    const canCommit = async () => {
      if (!(await allowed()) || (await activePage(url)) !== tabId) return false;
      const [current] = await chrome.bookmarks.get(bookmarkId);
      return current?.url === url && !current.unmodifiable;
    };
    if (!(await canCommit())) return;
    await savePageMetadata(
      bookmarkId,
      url,
      {
        description: clipMetadataField(captured.description),
        ogDescription: clipMetadataField(captured.ogDescription),
        keywords: clipMetadataField(captured.keywords),
      },
      Date.now(),
      canCommit,
    );
  } catch {
    // Missing host access or a navigated tab must not block the save review.
  }
}
