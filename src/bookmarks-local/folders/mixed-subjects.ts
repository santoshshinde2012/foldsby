import type { ManagerFolder } from "../../lib/bookmarks/manager";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { withTopics } from "../../lib/bookmarks/topic-index";
import { vocabularyTopics } from "../topic-vocabulary";
import { eligibleSaveUrl, suggestionTitle } from "../suggestions/eligibility";
import { broadName } from "./content-names";
import { isPlaceholder } from "./naming";

const platforms = "Developer platforms";
const repositories = "Code repositories";
export const developerCollection = "Developer platforms & repositories";
const parent = new Map(vocabularyTopics.map((t) => [t.name, t.parent]));
const subjects = new Set([platforms, repositories, ...parent.keys()]);

export function isMixedCandidate(folder: ManagerFolder) {
  const label = folder.name.trim();
  if (/^(?:reading|inbox|read later|archive|saved)$/iu.test(label)) return false;
  if (
    broadName(label) ||
    isPlaceholder(folder) ||
    label === developerCollection ||
    label === "Software engineering"
  )
    return true;
  const pair = label.split(" & ");
  return (
    pair.length === 2 &&
    pair.every((name) => subjects.has(name)) &&
    !topicLineage(pair[0]!).includes(pair[1]!) &&
    !topicLineage(pair[1]!).includes(pair[0]!)
  );
}

// Narrow the projection before topic matching. Private fields, the current
// hierarchy and URL routes never vote for a native name or topic group.
export function nativeTopics(pages: readonly ManagerBookmark[]): ManagerBookmark[] {
  const input: ManagerBookmark[] = [];
  for (const { id, title, url, host, parentId, dateAdded, unmodifiable } of pages) {
    if (unmodifiable || !eligibleSaveUrl(url)) continue;
    input.push({
      id,
      title,
      url,
      host,
      parentId,
      dateAdded,
      folderName: "",
      folderPath: "",
      folderNames: [],
    });
  }
  return input.length ? withTopics(input, vocabularyTopics) : [];
}

export function topicLineage(topic: string) {
  const chain: string[] = [];
  for (let t: string | undefined = topic; t && !chain.includes(t); t = parent.get(t)) chain.push(t);
  return chain;
}

// Developer subdomains signal a developer product, not every bookmark
// from the parent brand. Require independent title evidence as well.
export function pageSubject(page: ManagerBookmark) {
  const host = new URL(page.url).hostname.replace(/^www\./, "");
  const title = suggestionTitle(page.title).replace(/\S*[@?=#%/\\]\S*/gu, " ");
  if (
    /^(?:[\w-]+-)?(?:developers?|dev|api|docs)\.[^.]+\./iu.test(host) &&
    /\b(?:developers?|apis?|sdk|debugger|validator|playground|documentation)\b/iu.test(title)
  )
    return platforms;
  if (
    /^(?:github\.com|gitlab\.com|bitbucket\.org)$/u.test(host) &&
    (/^[\w.-]+\/[\w.-]+(?:\s|:|$)/u.test(page.title) ||
      /\b(?:repo|repository|source code)\b/iu.test(title))
  )
    return repositories;
  const labels = page.namingTopicNames ?? [];
  const specific = labels.filter(
    (name) => !labels.some((other) => other !== name && topicLineage(other).includes(name)),
  );
  return specific.length === 1 ? specific[0] : undefined;
}

export function combinedName(a: string, b: string) {
  const names = [a, b].sort();
  if (names.includes(platforms) && names.includes(repositories)) return developerCollection;
  return names.join(" & ");
}
