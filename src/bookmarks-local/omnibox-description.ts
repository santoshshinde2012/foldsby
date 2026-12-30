import { matchPattern } from "./search-highlight";
import { type ManagerBookmark } from "../lib/bookmarks/search";

// Chrome parses these labels as XML. Remove lone surrogates, controls and
// directional overrides, while retaining complete Unicode characters. A
// word joiner stops Chrome reading a literal "%s" as its query placeholder.
function label(value: string, limit = 80): string {
  const clean = value
    .replace(/[\s\p{Cc}\p{Cs}\p{Bidi_Control}\uFFFE\uFFFF]+/gu, " ")
    .trim()
    .replaceAll("%s", "%\u2060s");
  if (clean.length <= limit) return clean;
  const chars = Array.from(clean.slice(0, 2 * limit + 1));
  return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : clean;
}

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/** Match literal typed words before escaping so that an "amp" query can
 * never split &amp; or introduce markup. Keep punctuation out of the regexp. */
function highlighter(text: string) {
  const pattern = matchPattern(text);
  if (!pattern) return escapeXml;
  return (value: string) =>
    value
      .split(pattern)
      .map((part, i) => (i % 2 ? `<match>${escapeXml(part)}</match>` : escapeXml(part)))
      .join("");
}

export function describeBookmarks(
  bookmarks: readonly ManagerBookmark[],
  text: string,
): chrome.omnibox.SuggestResult[] {
  const highlight = highlighter(text);
  return bookmarks.map((bm) => {
    const title = label(bm.title) || bm.host || label(bm.url.split(/[?#]/u)[0]!);
    const folder = label(bm.folderName, 36);
    const pieces = [highlight(title)];
    if (folder) pieces.push(`<dim>· ${highlight(folder)}</dim>`);
    if (bm.host && title.toLowerCase() !== bm.host) pieces.push(`<url>${highlight(bm.host)}</url>`);
    return { content: bm.url, description: pieces.join(" ") };
  });
}
