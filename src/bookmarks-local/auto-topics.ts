import type { ManagerBookmark } from "../lib/bookmarks/search";
import {
  TOPIC_MAX_COUNT,
  TopicCatalogSchema,
  TopicTextSchema,
  topicKey,
  type Topic,
} from "../lib/bookmarks/topic-catalog";
import { withTopics } from "../lib/bookmarks/topic-index";
import { opaque, webAddress } from "../lib/bookmarks/topic-path";
import { topicEvidenceTitle } from "./link-context";
import { vocabularyTopics } from "./topic-vocabulary";

export interface TopicSuggestion {
  topic: Topic;
  /** Unique links in this subtree, including overlapping direct matches. */
  count: number;
}

function owners(topics: readonly Topic[]) {
  const labels = new Map<string, string>();
  for (const topic of topics)
    for (const label of [topic.name, ...topic.aliases]) labels.set(topicKey(label), topic.name);
  return labels;
}
const known = owners(vocabularyTopics);
const noise =
  /^(?:misc|google|learn|labs|work|projects?|stuff|library|other|reading|read|general|favorites?|bookmarks?|links?|unsorted|saved|untitled|new folder|archive|private|personal|default|resources?|localhost)$/iu;

// A folder can supply a user-defined term. Require that exact phrase in
// independent titles on two sites. No label is mined from a title or URL.
// Never promote notes, keywords, file paths or private page metadata.
function localTerms(pages: readonly ManagerBookmark[], saved: Map<string, string>) {
  const evidence = new Map<string, { hosts: Set<string>; name: string; parents: Set<string> }>();
  for (const page of pages) {
    const name = page.folderName.trim();
    const key = topicKey(name);
    if (
      known.has(key) ||
      saved.has(key) ||
      noise.test(name) ||
      name.length < 3 ||
      opaque(name) ||
      !/^[\p{L}\p{M}][\p{L}\p{M} -]+$/u.test(name) ||
      !TopicTextSchema.safeParse(name).success
    )
      continue;
    const parts = page.title.slice(0, 256).split(/\S*[@?=#%/\\.:]\S*/gu);
    if (
      !parts.some((part) =>
        (" " + topicKey(part).replace(/[^\p{L}\p{M}-]+/gu, " ") + " ").includes(" " + key + " "),
      )
    )
      continue;
    const entry = evidence.get(key) ?? {
      hosts: new Set<string>(),
      name,
      parents: new Set<string>(),
    };
    entry.hosts.add(new URL(page.url).hostname.replace(/^www\./u, ""));
    const parent = topicKey((page.folderNames ?? page.folderPath.split(" / ")).at(-2) ?? "");
    entry.parents.add(saved.get(parent) ?? known.get(parent) ?? "");
    if (name < entry.name) entry.name = name;
    evidence.set(key, entry);
  }
  const terms: Topic[] = [];
  for (const { name, hosts, parents } of evidence.values()) {
    if (hosts.size < 2) continue;
    const parent = parents.size === 1 ? [...parents][0] : undefined;
    terms.push({ name, aliases: [], ...(parent ? { parent } : {}) });
  }
  return terms.sort((a, b) => (a.name < b.name ? -1 : 1));
}

function tally(pages: ManagerBookmark[], topics: readonly Topic[]) {
  const counts = new Map<string, number>();
  for (const row of withTopics(pages, topics))
    for (const name of row.topicNames ?? []) counts.set(name, (counts.get(name) ?? 0) + 1);
  return counts;
}

/** Compile a library-specific, reviewable forest. Saved names and aliases
 * always win. The store validates again against its current revision. */
export function suggestTopics(
  bookmarks: readonly ManagerBookmark[],
  catalog: readonly Topic[],
): TopicSuggestion[] {
  const capacity = TOPIC_MAX_COUNT - catalog.length;
  if (capacity <= 0 || !bookmarks.length) return [];
  const saved = owners(catalog);
  const evidence: ManagerBookmark[] = [];
  for (const bookmark of bookmarks) {
    if (!webAddress(bookmark.url)) continue;
    const page = { ...bookmark, title: topicEvidenceTitle(bookmark.title) };
    delete page.note;
    delete page.pageMeta;
    delete page.folderContext;
    evidence.push(page);
  }
  if (!evidence.length) return [];
  const pool = new Map<string, Topic>();
  for (const topic of [...vocabularyTopics, ...localTerms(evidence, saved)]) {
    if (saved.has(topicKey(topic.name))) continue;
    const parent = topic.parent && (saved.get(topicKey(topic.parent)) ?? topic.parent);
    pool.set(topic.name, {
      name: topic.name,
      aliases: topic.aliases.filter((a) => !saved.has(topicKey(a))),
      ...(parent ? { parent } : {}),
    });
  }
  const counts = tally(evidence, [...catalog, ...pool.values()]);
  const ranked = [...pool.values()]
    .filter((t) => counts.has(t.name))
    .sort((a, b) => counts.get(b.name)! - counts.get(a.name)!);
  const selected = new Map<string, Topic>();
  // Never truncate a branch in the middle of a parent chain.
  for (const candidate of ranked) {
    if (selected.size === capacity) break;
    const branch: Topic[] = [];
    for (
      let next: Topic | undefined = candidate;
      next && !selected.has(next.name);
      next = next.parent ? pool.get(next.parent) : undefined
    ) {
      if (branch.includes(next)) throw new Error("Circular vocabulary");
      branch.push(next);
    }
    if (selected.size + branch.length <= capacity)
      for (const topic of branch.reverse()) selected.set(topic.name, topic);
  }
  if (!selected.size) return [];
  const preview = TopicCatalogSchema.parse([...catalog, ...selected.values()]);
  // Recompute actual coverage after truncation and include the user's
  // search-only fields here, once the set of suggestions is fixed.
  const matches = tally([...bookmarks], preview);
  return preview.slice(catalog.length).flatMap((topic) => {
    const count = matches.get(topic.name);
    return count ? [{ topic, count }] : [];
  });
}
