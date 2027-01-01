import { canonicalBookmarkUrl } from "../../lib/bookmarks/dupes";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { softwareDesignEvidence } from "../../lib/bookmarks/software-design";
import {
  hasUnspacedScript,
  segmentUnspaced,
  STANDARD_CATEGORIES,
  tokenize,
  TOPIC_LEXICON,
} from "../../shared/bookmarks";
import { eligibleSaveUrl, suggestionTitle } from "../suggestions/eligibility";

interface Count {
  label: string;
  count: number;
}
type Counts = Map<string, Count>;
export interface Pattern {
  personal?: Count | undefined;
  pages: number;
  topic: Count | undefined;
  category: Count | undefined;
  word: Count | undefined;
  terms: Count[];
  sites: Count[];
}

// Build one reverse index from the same taxonomy used for native saves.
// Strip the TLD before classification: a .dev address is not evidence for
// moving a folder to Development.
function index(entries: readonly { label: string; keywords: readonly string[] }[]) {
  const result = new Map<string, Set<string>>();
  for (const { label, keywords } of entries)
    for (const token of keywords.flatMap(tokenize)) {
      const labels = result.get(token) ?? new Set<string>();
      labels.add(label);
      result.set(token, labels);
    }
  return result;
}
const topics = index(TOPIC_LEXICON.map(({ topic, keywords }) => ({ label: topic, keywords })));
const categories = index(
  STANDARD_CATEGORIES.map(({ name, keywords }) => ({ label: name, keywords })),
);
const ambiguous = new Set([
  "next",
  "go",
  "compose",
  "express",
  "spring",
  "rust",
  "swift",
  "helm",
  "prompt",
  "node",
  "pip",
  "git",
  "react",
]);
const filler = new Set(
  tokenize(
    "guide tutorial overview reference article blog introduction documentation docs learning learn from into with this that your why what how using about more news example examples best top free tips new home page latest welcome start started today getting handbook complete quick practical index official online video read website book notes tools beginners resources links login sign account profile email password token secret code access private download these their all are for have will can not you out when where and the und der die das ein eine mit für les des une dans sur pour con para las los del una que por dos com uma",
  ),
);

function count(table: Counts, label: string, key = label.normalize("NFKC").toLowerCase()) {
  const value = table.get(key);
  if (value) value.count++;
  else table.set(key, { label, count: 1 });
}

function winner(scores: ReadonlyMap<string, number>): string | undefined {
  let best: string | undefined,
    high = 0;
  for (const [label, score] of scores) {
    if (score > high) {
      best = label;
      high = score;
    } else if (score === high) best = undefined;
  }
  return best;
}

function classify(catalog: typeof topics, title: Set<string>, host: Set<string>) {
  const scores = new Map<string, number>();
  for (const key of new Set([...title, ...host])) {
    if (ambiguous.has(key) && !host.has(key) && key !== "react" && key !== "git") continue;
    for (const label of catalog.get(key) ?? []) {
      // A title wins over incidental hosting (for example GitHub).
      const weight = (title.has(key) ? 3 : 0) + (host.has(key) ? 1 : 0);
      scores.set(label, (scores.get(label) ?? 0) + weight);
    }
  }
  return winner(scores);
}

function titleWords(title: string) {
  const words = new Map<string, string>();
  for (const run of title.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []) {
    for (const token of hasUnspacedScript(run) ? segmentUnspaced(run) : [run]) {
      if (
        token.length > 28 ||
        token.length < (hasUnspacedScript(token) ? 2 : 3) ||
        !/^[\p{L}\p{M}]+$/u.test(token)
      )
        continue;
      const key = tokenize(token)[0];
      if (!key || filler.has(key) || topics.has(key) || ambiguous.has(key)) continue;
      words.set(key, token);
    }
  }
  // Keep adjacency and order from the title. Removing stop words first
  // would turn "painting for artists" into the invented "painting artists".
  const phrases = new Map<string, string>();
  let previous: string | undefined;
  for (const token of title.split(/\s+/u)) {
    const word = words.get(tokenize(token)[0] ?? "");
    const literal = word && token.toLowerCase() === word.toLowerCase() ? word : undefined;
    if (literal && previous && previous !== literal) {
      const phrase = previous + " " + literal;
      phrases.set(phrase.toLowerCase(), phrase);
    }
    previous = literal;
  }
  return { words, phrases };
}

export function pageSignals(bm: Pick<ManagerBookmark, "title" | "url">) {
  // Never copy a URL path, query string, personal note or email address
  // into a suggested name or keyword. Only use the public host and title.
  const title = suggestionTitle(bm.title).replace(/\S*[@?=#]\S*/gu, " ");
  const host = new URL(bm.url).hostname.replace(/^www\./, "");
  const hostKeys = new Set(tokenize(host.slice(0, host.lastIndexOf("."))));
  // A repository host is evidence for a keyword, not for Git as
  // the subject of everything published on that platform.
  for (const platform of ["github", "gitlab"]) hostKeys.delete(platform);
  const titleKeys = new Set(tokenize(title));
  // A page title can repeat the platform brand as a suffix or prefix.
  if (/(?:^|\.)(?:github|gitlab)\.com$/u.test(host)) titleKeys.delete(host.split(".").at(-2)!);
  const design = softwareDesignEvidence(bm.title);
  if (design.topics.size) {
    // An engineering phrase alone cannot justify a move to visual Design.
    // Remove its constituent words before counting generic title hints.
    const topic = design.topics.size === 1 ? [...design.topics][0] : undefined;
    return { host, topic, category: undefined, ...titleWords(design.remaining) };
  }
  const topic = classify(topics, titleKeys, hostKeys);
  const category = classify(categories, titleKeys, hostKeys);
  return { host, topic, category, ...titleWords(title) };
}

interface Bucket {
  seen: Set<string>;
  personal: Counts;
  topic: Counts;
  category: Counts;
  words: Counts;
  phrases: Counts;
  sites: Counts;
}

function majority(counts: Counts, total: number) {
  let top: Count | undefined;
  for (const row of counts.values()) {
    if (row.count >= 2 && row.count * 3 >= total * 2 && (!top || row.count > top.count)) top = row;
  }
  return top;
}

function compare(a: Count, b: Count) {
  return b.count - a.count || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0);
}

// Each canonical page votes once in its immediate folder. A subfolder's
// niche must not change the name of its entire branch or sibling searches.
export async function collectPatterns(
  bookmarks: readonly ManagerBookmark[],
  eligible: ReadonlySet<string>,
  checkpoint?: () => Promise<void>,
  onPage?: (folderId: string, url: string, topic?: string, category?: string) => void,
): Promise<Map<string, Pattern>> {
  const buckets = new Map<string, Bucket>();
  for (const [i, bm] of bookmarks.entries()) {
    if (checkpoint && i % 128 === 0) await checkpoint();
    if (bm.unmodifiable || !eligible.has(bm.parentId) || !eligibleSaveUrl(bm.url)) continue;
    let bucket = buckets.get(bm.parentId);
    if (!bucket) {
      bucket = {
        seen: new Set(),
        personal: new Map(),
        topic: new Map(),
        category: new Map(),
        words: new Map(),
        phrases: new Map(),
        sites: new Map(),
      };
      buckets.set(bm.parentId, bucket);
    }
    const unique = canonicalBookmarkUrl(bm.url);
    if (bucket.seen.has(unique)) continue;
    bucket.seen.add(unique);
    // The topic index supplies canonical names from sanitized titles, hosts
    // and explicit tags. Compatibility folding would merge distinct topics.
    if (bm.namingTopicNames)
      for (const name of new Set(bm.namingTopicNames)) count(bucket.personal, name, name);
    const { host, topic, category, words, phrases } = pageSignals(bm);
    onPage?.(bm.parentId, unique, topic, category);
    if (topic) count(bucket.topic, topic);
    if (category) count(bucket.category, category);
    for (const label of words.values()) count(bucket.words, label);
    for (const label of phrases.values()) count(bucket.phrases, label);
    if (host.length <= 52 && !host.split(".").some((part) => part.length > 22))
      count(bucket.sites, host);
  }
  const result = new Map<string, Pattern>();
  for (const [id, bucket] of buckets) {
    const pages = bucket.seen.size;
    if (pages < 2) continue;
    const words = [...bucket.words.values()].filter((row) => row.count >= 2).sort(compare);
    const phrases = [...bucket.phrases.values()].filter((row) => row.count >= 2).sort(compare);
    const compound =
      phrases[0] &&
      phrases[0].count === words[0]?.count &&
      phrases[0].count !== phrases[1]?.count &&
      phrases[0].count * 3 >= pages * 2
        ? phrases[0]
        : undefined;
    const parts = new Set(compound?.label.toLowerCase().split(" "));
    const hints = compound
      ? [compound, ...words.filter((word) => !parts.has(word.label.toLowerCase()))]
      : words;
    const sites = [...bucket.sites.values()].filter((site) => site.count >= 2).sort(compare);
    const terms = [...hints, ...bucket.topic.values(), ...sites]
      .filter((row) => row.count >= 2 && row.count * 5 >= pages)
      .sort(compare);
    // Tied title words are useful search hints, but not a clear new name.
    const word =
      words[0] && words[0].count !== words[1]?.count && words[0].count * 3 >= pages * 2
        ? words[0]
        : undefined;
    const personal = [...bucket.personal.values()].sort(compare);
    result.set(id, {
      personal:
        personal[0]?.count !== personal[1]?.count ? majority(bucket.personal, pages) : undefined,
      pages,
      topic: majority(bucket.topic, pages),
      category: majority(bucket.category, pages),
      word: compound ?? word,
      terms,
      sites,
    });
  }
  return result;
}
