import { STANDARD_CATEGORIES, tokenize } from "../../shared/bookmarks";
import { inverseFolderFrequency } from "./folder-frequency";
import type { SingleSignals } from "./single-signals";
import { parentTopic, usefulWord } from "./single-topics";

// A resource can have a format as well as a subject. Reuse the standard
// dictionaries where available. These are internal nodes, never labels
// taken from a user's folder tree or text sent to a service.
const formatTerms = new Map<string, Set<string>>();
function register(name: string, vocabulary: string) {
  for (const word of tokenize(vocabulary)) {
    const names = formatTerms.get(word) ?? new Set<string>();
    names.add(name);
    formatTerms.set(word, names);
  }
}
for (const { name, keywords } of STANDARD_CATEGORIES) {
  if (name === "Reference" || name === "Reading") register(name, keywords.join(" "));
}
register("Video", "video playback streaming webinar screencast movie film clip");
register("Audio", "audio music playlist podcast song");
register("Learning", "learn learning course tutorial curriculum lecture lesson training workshop");
register("Discussion", "question answer discussion forum thread");
register("Development", "developer sdk programmer programming api software");

interface Link {
  key: string;
  kind: "format" | "parent" | "subject";
  source: string;
}

function links(page: SingleSignals, topic?: string) {
  const result: Link[] = [];
  if (topic) {
    result.push({ key: "subject:" + topic, kind: "subject", source: topic });
    const parent = parentTopic(topic);
    if (parent) result.push({ key: "parent:" + parent, kind: "parent", source: topic });
  }
  // A title repeated in a slug gives a term no extra votes. Keep equal
  // matches rather than resolving ambiguity by dictionary order.
  const counts = new Map<string, number>();
  let best = 0;
  for (const term of new Set([...page.title, ...page.host, ...page.path])) {
    const names = formatTerms.get(term);
    if (!names) continue;
    for (const name of names) {
      const hits = (counts.get(name) ?? 0) + 1;
      counts.set(name, hits);
      best = Math.max(best, hits);
    }
  }
  for (const [name, hits] of counts)
    if (hits === best) result.push({ key: "format:" + name, kind: "format", source: page.domain });
  return result;
}

interface Support {
  total: number;
  hits: number;
  // Null after a second distinct hostname (format) or child topic (parent).
  source: string | null;
  common?: { title: Set<string>; path: Set<string> };
}

// A URL slug can copy several words from a title. Exclude every
// copied word on both sides of a specialist match.
function pathOnly(page: SingleSignals, term: string) {
  return page.path.has(term) && !page.title.has(term);
}

function observe(support: Support, link: Link, page: SingleSignals) {
  if (link.source !== support.source) support.source = null;
  support.hits++;
  if (link.kind !== "subject") return;
  if (!support.common) {
    support.common = {
      title: new Set([...page.title].filter(usefulWord)),
      path: new Set([...page.path].filter((term) => usefulWord(term) && pathOnly(page, term))),
    };
  } else {
    for (const term of support.common.title)
      if (!page.title.has(term)) support.common.title.delete(term);
    for (const term of support.common.path)
      if (!pathOnly(page, term)) support.common.path.delete(term);
  }
}

function strength(
  link: Link,
  row: Support,
  page: SingleSignals,
  id: string,
  direct: ReadonlyMap<string, number>,
) {
  if (row.hits < 2 || row.hits * 2 < row.total) return 0;
  // Only bridge sibling topics when distinct children support the
  // parent and there is no direct evidence, even a tie, to override.
  if (link.kind === "parent") return !direct.size && row.source === null ? 0.25 : 0;
  // One publisher's URL convention does not establish a resource type.
  // A format can introduce a new candidate only for a unanimous folder.
  if (link.kind === "format")
    return row.source === null && (direct.has(id) || row.hits === row.total) ? 0.75 : 0;
  // A specialist folder must have a consistent subject and independent
  // recurring terms across title and path. A copied slug alone is weak.
  if (row.hits === row.total && row.common) {
    if (![...row.common.title].some((term) => page.title.has(term))) return 0;
    for (const part of row.common.path) if (pathOnly(page, part)) return 1.5;
  }
  return 0;
}

// Construct one sparse graph per training scope. No page objects are
// retained. As in the direct index, drop a hub in full when it exceeds
// the limit, so changing iteration order cannot change which folders win.
export function createPredictionGraph(folderCount: number, maxPostings: number) {
  const index = new Map<string, Map<string, Support> | null>();
  let pages = 0;
  function add(id: string, total: number, page: SingleSignals, topic?: string) {
    pages++;
    for (const link of links(page, topic)) {
      let entries = index.get(link.key);
      if (entries === null) continue;
      if (!entries) {
        entries = new Map();
        index.set(link.key, entries);
      }
      let row = entries.get(id);
      if (!row) {
        if (entries.size >= maxPostings) {
          index.set(link.key, null);
          continue;
        }
        row = { total, hits: 0, source: link.source };
        entries.set(id, row);
      }
      observe(row, link, page);
    }
  }

  function evidence(
    page: SingleSignals,
    topic: string | undefined,
    direct: ReadonlyMap<string, number>,
  ) {
    const bonuses = new Map<string, number>();
    for (const link of links(page, topic)) {
      const entries = index.get(link.key);
      if (!entries) continue;
      let hits = 0;
      for (const entry of entries.values()) hits += entry.hits;
      if (hits === pages) continue;
      const rarity = inverseFolderFrequency(folderCount, entries.size);
      for (const [id, row] of entries) {
        const weight = strength(link, row, page, id, direct);
        // Paths can describe the same clue. Use only the strongest path.
        const score = weight * rarity * (row.hits / row.total);
        if (score > (bonuses.get(id) ?? 0)) bonuses.set(id, score);
      }
    }
    return bonuses;
  }
  return { add, evidence };
}
