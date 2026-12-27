import { anchorFolder } from "../../shared/bookmarks";
import type { CleanupProfile } from "./cleanup-signals";
import { vocabulary } from "./vocabulary";

interface Single {
  source: CleanupProfile;
  target: CleanupProfile;
  reason: "site" | "topic" | "parent";
}

// A shared publishing service says little about the subject of a page.
const platform =
  /(?:^|\.)(?:(?:google|amazon)\.[a-z.]+|github\.com|gitlab\.com|bitbucket\.org|medium\.com|youtube\.com|youtu\.be|reddit\.com|wikipedia\.org|stackoverflow\.com|stackexchange\.com|quora\.com|wordpress\.com|substack\.com|dev\.to|notion\.so|notion\.site|pinterest\.com|facebook\.com|linkedin\.com|instagram\.com|twitter\.com|x\.com)$/u;
const filler = new Set(
  "new folder collection links link bookmarks saved notes misc miscellaneous unsorted other temporary temp docs documentation resources guides tutorials tools references examples".split(
    " ",
  ),
);
const label = (name: string) => name.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ");
const words = (name: string): string[] => label(name).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const distinctive = (word: string) =>
  !filler.has(word) && (word.length >= 4 || /[^\p{ASCII}]/u.test(word));

// Keep both folder labels accountable to the same evidence. A subject or
// shared tool shouldn't collapse Project A into Project B or React 17 into 18.
function fits(name: string, evidence: ReadonlySet<string>) {
  const parts = words(name);
  return parts.length > 0 && parts.every((word) => filler.has(word) || evidence.has(word));
}

function siteHints(host: string, target: CleanupProfile) {
  const product = vocabulary(host, {
    pages: target.urls.size,
    sites: [{ label: host, count: target.hosts.get(host)! }],
    topic: undefined,
    word: undefined,
    category: undefined,
    terms: [],
  });
  return [host.split(".")[0]!, ...(product ? [product.label, ...product.keywords] : [])];
}

function rank(source: CleanupProfile, target: CleanupProfile, parent: boolean) {
  const a = source.folder,
    b = target.folder;
  if (
    a.syncing !== b.syncing ||
    a.id === b.id ||
    target.urls.has(source.urls.values().next().value!)
  )
    return 0;
  if (parent && !a.untitled && !b.untitled && label(a.name) === label(b.name)) return 4;
  const repeated = (count = 0) => count >= 2 && count * 3 >= target.urls.size * 2;
  const site = [...source.hosts.keys()].find(
    (host) => !platform.test(host) && repeated(target.hosts.get(host)),
  );
  const named = anchorFolder(b.name);
  const topic = [...source.topics.keys()].find(
    (key) =>
      repeated(target.topics.get(key)) ||
      (key === named && (!target.topics.size || target.topics.has(key))),
  );
  if (!topic && source.topics.size && target.topics.size) return 0;
  const host = source.hosts.keys().next().value;
  const brand = host && platform.test(host) ? new Set(host.split(".")) : undefined;
  const terms = [...source.terms.keys()].filter(
    (term) => distinctive(term) && !brand?.has(term) && repeated(target.terms.get(term)),
  );
  const topical =
    !!topic || terms.length >= 2 || terms.some((term) => words(b.name).includes(term));
  if (!topical && (parent || !site)) return 0;
  const evidence = new Set(
    [
      ...terms,
      ...source.categories.keys(),
      ...source.topics.keys(),
      ...(site ? siteHints(site, target) : []),
    ].flatMap(words),
  );
  if (!fits(a.name, evidence) || !fits(b.name, evidence)) return 0;
  return Number(topical) + (site ? 2 : 0);
}

// Index only siblings in the same sync store. A common clue must never
// require comparing every singleton to every destination in a large import.
function keys(profile: CleanupProfile, target: boolean) {
  const { parentId, syncing } = profile.folder;
  const scope = JSON.stringify([parentId, syncing]);
  const result = new Set<string>();
  for (const [host, n] of profile.hosts)
    if (!platform.test(host) && (!target || n >= 2)) result.add(scope + "s:" + host);
  for (const topic of profile.topics.keys()) result.add(scope + "t:" + topic);
  for (const [term, n] of profile.terms)
    if (distinctive(term) && (!target || n >= 2)) result.add(scope + "w:" + term);
  if (target) {
    const named = anchorFolder(profile.folder.name);
    if (named) result.add(scope + "t:" + named);
  }
  return result;
}

export function suggestSingles(
  sources: readonly CleanupProfile[],
  destinations: readonly CleanupProfile[],
): Single[] {
  const byId = new Map(destinations.map((profile) => [profile.folder.id, profile]));
  const index = new Map<string, CleanupProfile[] | null>();
  for (const target of destinations) {
    if (target.urls.size < 2) continue;
    for (const key of keys(target, true)) {
      const group = index.get(key);
      if (group === undefined) index.set(key, [target]);
      else if (group?.length === 32) index.set(key, null);
      else group?.push(target);
    }
  }
  const proposals = new Map<string, Single | null>();
  sourcesLoop: for (const source of sources) {
    if (source.folder.count !== 1 || source.urls.size !== 1) continue;
    const parent = byId.get(source.folder.parentId);
    const options = new Set<CleanupProfile>();
    if (parent) options.add(parent);
    for (const key of keys(source, false)) {
      // Ignoring an overflowing bucket could hide an equally good match.
      const group = index.get(key);
      if (group === null) continue sourcesLoop;
      for (const target of group ?? []) options.add(target);
    }
    let best = 0;
    let winner: Single | undefined;
    for (const target of options) {
      const score = rank(source, target, parent === target);
      if (score > best) {
        best = score;
        winner = {
          source,
          target,
          reason: parent === target ? "parent" : score >= 2 ? "site" : "topic",
        };
      } else if (score === best) winner = undefined;
    }
    if (winner) {
      // Two sources can propose the same previously absent URL in one batch.
      const key = JSON.stringify([winner.target.folder.id, ...source.urls]);
      proposals.set(key, proposals.has(key) ? null : winner);
    }
  }
  return [...proposals.values()].filter((row) => row !== null);
}
