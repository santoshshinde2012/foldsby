import { t as translate } from "@/i18n";

// Schemes we refuse to open programmatically. `javascript:`/`data:` bookmarklets
// would execute in whatever context opens them; from the privileged extension
// page (or a fresh tab) that's a needless risk, and a bookmarklet can only do
// anything useful in the target *page* anyway — so we never auto-run them.
const UNSAFE_OPEN_SCHEMES = new Set(["javascript", "data", "vbscript"]);

/** Match the browser's URL parser, which strips ASCII tabs/newlines and leading
 * C0 controls before recognizing a scheme. A raw-text regex can approve a
 * javascript: bookmark that navigation subsequently normalizes and executes. */
function bookmarkScheme(url: string): string | null {
  if (typeof url !== "string" || !url) return null;
  try {
    return new URL(url).protocol.slice(0, -1);
  } catch {
    return null;
  }
}

/** Whether a bookmark URL is safe to open programmatically (Enter / popup /
 *  "open in new tab"). Plain anchor clicks are additionally guarded by the
 *  page CSP; this gates the JS-driven open paths. */
export function isSafeBookmarkUrl(url: string): boolean {
  const scheme = bookmarkScheme(url);
  return scheme !== null && !UNSAFE_OPEN_SCHEMES.has(scheme);
}

/**
 * Why this URL will not be opened — one short phrase, or null when it will.
 *
 * Beside the predicate, because it answers about the same rule and the two must
 * not disagree. The popup used to label every refusal "Bookmarklet — open it
 * from the bookmarks bar", which is true of `javascript:` and wrong twice over
 * for the other two schemes: a `data:` bookmark is not a bookmarklet, and the
 * advice does not work either, since Chrome blocks a top-level `data:`
 * navigation from the bookmarks bar as well.
 */
export function unopenableReason(url: string): string | null {
  if (isSafeBookmarkUrl(url)) return null;
  const scheme = bookmarkScheme(url);
  if (scheme === "javascript") return translate("common_bookmark_unopenable_bookmarklet");
  if (scheme === "data" || scheme === "vbscript") {
    return translate("common_bookmark_unopenable_blocked", { scheme });
  }
  return translate("common_bookmark_unopenable_no_address");
}

/** Strip protocol/www and lowercase a URL's host for matching + display. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}
