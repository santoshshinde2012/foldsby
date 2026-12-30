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

/** Enter in Chrome's keyword mode can supply either a suggestion URL or
 * ordinary text. Keep unsafe and incomplete URLs on the address path too.
 * A heading like "Node.js: modules" is prose despite parsing as a custom URL. */
export function hasAddressScheme(text: string): boolean {
  if (!text.includes(":")) return false;
  const clean = text.replace(/[\t\n\r]/gu, "");
  const prefix = /^([a-z][a-z0-9+.-]*):(\s?)/iu.exec(clean);
  if (!prefix) return bookmarkScheme(clean) !== null;
  if (!prefix[2]) return true;
  const scheme = prefix[1]!.toLowerCase();
  return (
    UNSAFE_OPEN_SCHEMES.has(scheme) ||
    /^(?:https?|ftp|file|chrome(?:-extension)?|about|mailto|tel)$/u.test(scheme)
  );
}

/** Native web bookmarks have canonical URLs. The trailing slash provided
 * by URL separates the site from unrelated domains sharing its prefix. */
export function webAddressPrefix(query: string): string | null {
  if (!/^https?:\/\/\S+$/iu.test(query)) return null;
  try {
    return new URL(query).href;
  } catch {
    return null;
  }
}

/** Bare sites are still text queries. Recognize a real host for ranking
 * without hiding matching technical labels, e.g. "Node.js". */
export function searchedHost(query: string): string {
  return /^[\p{L}\p{M}\p{N}_.-]+\.[\p{L}\p{M}\p{N}-]+\/?$/u.test(query)
    ? hostOf("https://" + query)
    : "";
}
