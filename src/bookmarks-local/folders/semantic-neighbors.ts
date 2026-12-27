import { isPrivateHost } from "../../lib/bookmarks/link-health";
import { tokenize } from "../../shared/bookmarks";
import { eligibleDestination } from "../suggestions/eligibility";
import type { CleanupProfile } from "./cleanup-signals";
import { canReviewSingle } from "./single-context";
import { matchingChannels, pageWords, usefulWord, type Clue } from "./single-topics";

interface Anchor {
  id: string;
  urls: ReadonlySet<string>;
  topic: string;
  keyword: boolean;
}

type LabelFor = (name: string) => string | undefined;
type Lookup = (source: CleanupProfile) => { topic: string; clues: Clue[] } | undefined;
const bucketLimit = 32;
const scope = ({ folder }: CleanupProfile) => JSON.stringify([folder.parentId, folder.syncing]);

function anchorFor(
  profile: CleanupProfile,
  context: string | undefined,
  labelFor: LabelFor,
): Anchor | undefined {
  const { folder, urls } = profile;
  let topic = labelFor(folder.name.trim());
  let keyword = false;
  for (const text of context?.split(/[,，،、]/u) ?? []) {
    const label = labelFor(text.trim());
    if (!label) continue;
    if (topic && label !== topic) return;
    topic = label;
    keyword = true;
  }
  return topic ? { id: folder.id, urls, topic, keyword } : undefined;
}

// cleanupProfiles has already validated the original URLs, deduplicated pages
// and excluded private paths from the evidence. A shared domain must not
// supply the second word just because it appeared on every saved page.
export async function buildNeighbors(
  profiles: readonly CleanupProfile[],
  contexts: ReadonlyMap<string, string>,
  labelFor: LabelFor,
  checkpoint?: () => Promise<void>,
): Promise<Lookup> {
  const index = new Map<string, Anchor[] | null>();
  let work = 0;
  for (const [i, p] of profiles.entries()) {
    if (checkpoint && i % 128 === 0) await checkpoint();
    if (!eligibleDestination(p.folder) || p.urls.size < 2 || !p.evidence) continue;
    const anchor = anchorFor(p, contexts.get(p.folder.id), labelFor);
    if (!anchor) continue;
    const brands = new Set<string>();
    let safe = true;
    for (const host of p.hosts.keys()) {
      if (checkpoint && ++work % 512 === 0) await checkpoint();
      if (isPrivateHost(host)) {
        safe = false;
        break;
      }
      for (const token of tokenize(host.slice(0, host.lastIndexOf(".")))) brands.add(token);
    }
    if (!safe) continue;
    const common: string[] = [];
    for (const [word, n] of p.evidence) {
      if (checkpoint && ++work % 512 === 0) await checkpoint();
      if (n >= 2 && n * 3 >= p.urls.size * 2 && !brands.has(word) && usefulWord(word))
        common.push(word);
    }
    if (common.length < 2) continue;
    const prefix = scope(p);
    for (const word of common) {
      const key = prefix + word;
      const bucket = index.get(key);
      if (bucket === undefined) index.set(key, [anchor]);
      else if (bucket?.length === bucketLimit) index.set(key, null);
      else bucket?.push(anchor);
    }
  }

  return (source) => {
    const { folder, page, urls } = source;
    if (
      !page ||
      folder.count !== 1 ||
      folder.totalCount !== 1 ||
      urls.size !== 1 ||
      !eligibleDestination(folder) ||
      !canReviewSingle(source) ||
      contexts.has(folder.id) ||
      isPrivateHost(page.domain) ||
      [...source.hosts.keys()].some(isPrivateHost)
    )
      return;
    const url = urls.values().next().value!;
    const prefix = scope(source);
    const matches = new Map<Anchor, Set<string>>();
    for (const word of pageWords(page)) {
      if (page.host.has(word)) continue;
      const bucket = index.get(prefix + word);
      // Overflow may hide a conflicting topic. Do not keep an arbitrary prefix.
      if (bucket === null) return;
      for (const anchor of bucket ?? []) {
        if (anchor.id === folder.id || anchor.urls.has(url)) continue;
        const hit = matches.get(anchor) ?? new Set<string>();
        hit.add(word);
        matches.set(anchor, hit);
      }
    }
    // Count distinct terms within one collection, never one word from each
    // of two unrelated folders or two copies of one word in different fields.
    let topic: string | undefined;
    let keyword = false;
    const support = new Set<string>();
    for (const [anchor, words] of matches) {
      if (words.size < 2 || ![...words].some((word) => page.title.has(word))) continue;
      if (topic && topic !== anchor.topic) return;
      topic = anchor.topic;
      keyword ||= anchor.keyword;
      for (const word of words) support.add(word);
    }
    const own = labelFor(folder.name.trim());
    if (!topic || (own && own !== topic)) return;
    const clues: Clue[] = [...matchingChannels(page, support), "library"];
    if (keyword) clues.push("keyword");
    return { topic, clues };
  };
}
