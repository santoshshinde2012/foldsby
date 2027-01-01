import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { pathParts, webAddress } from "../../lib/bookmarks/topic-path";
import { suggestionTitle } from "../suggestions/eligibility";
import { developerCollection } from "./mixed-subjects";

type Link = Pick<ManagerBookmark, "id" | "title" | "url">;
type Role = "tool" | "export" | "article" | "profile";

const technical =
  /\b(?:developers?|development|programming|engineering|software|code|coding|github|javascript|typescript|python|apis?|ai|machine learning|web dev|devops)\b/iu;

// Only match the public profile shape. Compare the handle locally without
// introducing it into any generated label, keyword or persisted rule.
function profile(url: URL, title: string): boolean {
  const handle = /^\/([a-z0-9_]{1,15})\/?$/iu.exec(url.pathname)?.[1];
  if (!handle || /^(?:home|search|explore|messages|settings|notifications|i)$/iu.test(handle))
    return false;
  const displayed = /\(@([a-z0-9_]{1,15})\)\s*(?:\/|\||on)\s*(?:X|Twitter)$/iu.exec(title)?.[1];
  return handle.toLowerCase() === displayed?.toLowerCase();
}

// Inspector tabs share one identity, even when the fragment differs.
export function inspectorAddress(address: string) {
  return /^chrome:\/\/inspect(?:[/?#]|$)/iu.test(address);
}

// Placement only. This never broadens the web classifier or the pages
// eligible for save suggestions, naming, navigation or network access.
function role(link: Link): Role | undefined {
  const title = suggestionTitle(link.title);
  if (
    /^chrome:\/\/inspect\/?(?:#devices)?$/iu.test(link.url) &&
    /\b(?:chrome dev(?:eloper )?tools|inspect devices)\b/iu.test(title)
  )
    return "tool";

  const url = webAddress(link.url);
  if (!url || url.port || !pathParts(url.pathname)) return;
  const host = url.hostname.replace(/^www\./u, "");
  if (host === "x.com" || host === "twitter.com")
    return profile(url, title) ? "profile" : undefined;

  if (
    host === "codepen.io" &&
    /^\/[\w-]+\/pen\/[\w-]+\/?$/u.test(url.pathname) &&
    /\bcodepen\b/iu.test(title)
  )
    return "tool";
  if (
    host === "jsfiddle.net" &&
    /^\/(?:[\w-]+\/)?[\w-]+\/?$/u.test(url.pathname) &&
    /\bjsfiddle\b/iu.test(title)
  )
    return "tool";

  // Match a file-format pair, independent of any tenant ID, image contents
  // or query string. A generic image or download is insufficient.
  if (/(?:^|[.-])sandbox\.[a-z]+$/u.test(host)) {
    const format = /^\/(?:api\/)?export-(png|svg|webp|jpe?g)\/?$/iu.exec(url.pathname)?.[1];
    const label = /^export-(png|svg|webp|jpe?g)(?:\s+\(\d{1,5}[×x]\d{1,5}\))?$/iu.exec(title)?.[1];
    return format && format.toLowerCase() === label?.toLowerCase() ? "export" : undefined;
  }

  const words = title.replace(/\S*[@?=#%/\\]\S*/gu, " ");
  if (!technical.test(words)) return;
  const publication =
    /^(?:dev\.to|medium\.com)$/u.test(host) && /^\/[\w-]+\/[\w-]+\/?$/u.test(url.pathname);
  const article =
    /^\/(?:blog|articles|posts)\/[\w-]+\/?$/iu.test(url.pathname) &&
    /\b(?:blog|article|guide|tutorial)\b/iu.test(words);
  return publication || article ? "article" : undefined;
}

export function developerGroups(name: string, remaining: readonly Link[]): [string, string[]][] {
  if (!/^(?:dev|developer)$/iu.test(name.trim()) && name.trim() !== developerCollection) return [];
  const tools: string[] = [],
    reading: string[] = [];
  const articles = new Set<string>();
  let hasTool = false,
    hasExport = false;
  for (const link of remaining) {
    const kind = role(link);
    if (!kind) continue;
    if (kind === "article") {
      // Another fragment or query on one article cannot anchor a group.
      const url = new URL(link.url);
      articles.add(url.hostname.replace(/^www\./u, "") + url.pathname.replace(/\/$/u, ""));
    }
    if (kind === "tool") hasTool = true;
    if (kind === "export") hasExport = true;
    if (kind === "article" || kind === "profile") reading.push(link.id);
    else tools.push(link.id);
  }
  const groups: [string, string[]][] = [];
  if (hasTool && hasExport) groups.push(["Developer tools & exports", tools]);
  // Profiles cannot establish a technical subject by themselves.
  if (articles.size >= 2) groups.push(["Articles & community", reading]);
  return groups;
}
