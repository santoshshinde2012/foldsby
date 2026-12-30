import { hasUnspacedScript, segmentUnspaced } from "@/shared";
import type { ManagerBookmark } from "./search";
import { qualifiedDesign, visualDesignTopic } from "./software-design";
import { topicKey, type Topic } from "./topic-catalog";
import { opaque, pathParts, webAddress } from "./topic-path";

interface PhraseNode {
  next: Map<string, PhraseNode>;
  topic?: Topic;
}

// Keep punctuation and spaces significant, including language names like C++.
// A whole word is an indivisible key, so "art" cannot match "cart" or "artist".
function units(text: string): string[] {
  const tokens = topicKey(text).match(/[\p{L}\p{M}\p{N}]+[+#]*|./gu) ?? [];
  if (!hasUnspacedScript(text)) return tokens;
  return tokens.flatMap((token) => (hasUnspacedScript(token) ? segmentUnspaced(token) : token));
}

// Keep the original phrase for quotes and the browser's dictionary words for
// unquoted searches, which split Chinese and Japanese into separate terms.
function searchLabels(topic: Topic): string {
  const labels = new Set<string>();
  for (const key of [topic.name, ...topic.aliases].map(topicKey)) {
    labels.add(key);
    if (hasUnspacedScript(key)) {
      for (const word of segmentUnspaced(key)) labels.add(word);
    }
  }
  return [...labels].join("\n");
}

/** Build one phrase trie per library snapshot. Matching walks only prefixes in
 * the input, never the full vocabulary for each field of every bookmark. */
function compileMatcher(topics: readonly Topic[]) {
  const root: PhraseNode = { next: new Map() };
  for (const topic of topics) {
    for (const phrase of [topic.name, ...topic.aliases]) {
      let node = root;
      for (const unit of units(phrase)) {
        let child = node.next.get(unit);
        if (!child) {
          child = { next: new Map() };
          node.next.set(unit, child);
        }
        node = child;
      }
      node.topic = topic;
    }
  }
  const [name, , alias] = visualDesignTopic;
  const visual = root.next.get(topicKey(name))?.topic;
  const visualDesign = visual?.name === name && visual.aliases.includes(alias);
  return (matches: Set<Topic>, field?: string) => {
    if (!field) return;
    // Fields, inherited descriptions and aliases must never complete each
    // other's phrases. URL text is handled separately using parsed components.
    for (const part of field.split(/\bhttps?:\/\/\S+|[\r\n]/giu)) {
      const tokens = units(part);
      for (let i = 0; i < tokens.length; i++) {
        // "Node.js" may be a deliberate alias. Starting a second match at
        // "js" would also label every script filename as JavaScript.
        if (tokens[i - 1] === "." && fileSuffix.test(tokens[i]!)) continue;
        let node: PhraseNode | undefined = root;
        for (let j = i; node && j < tokens.length; j++) {
          node = node.next.get(tokens[j]!);
          if (visualDesign && i === j && node?.topic === visual && qualifiedDesign(tokens, i))
            continue;
          if (node?.topic) matches.add(node.topic);
        }
      }
    }
  };
}

const fileSuffix = /^(?:html?|php|aspx?|jsp|m?js|cjs|css|pdf|md|json|xml)$/u;
const hostedSites = new Set([
  "github.io",
  "gitlab.io",
  "pages.dev",
  "vercel.app",
  "netlify.app",
  "blogspot.com",
  "web.app",
  "firebaseapp.com",
  "wordpress.com",
  "herokuapp.com",
]);

// Match a complete service alias like docs.google.com or react.dev, but
// never mine tenant names, subdomains or pieces of a hyphenated brand.
// The site-owner heuristic is only a topic hint, never an origin check.
function matchHost(address: URL, matches: Set<Topic>, labels: Map<string, Topic>) {
  const host = address.hostname.replace(/\.$/u, "");
  const parts = host.split(".");
  const countrySuffix = /\.(?:co|com|org|net|ac|edu|gov)\.[a-z]{2}$/u.test(host);
  const base = parts.length - (countrySuffix ? 3 : 2);
  for (let start = 0; start <= base; start++) {
    const exact = labels.get(parts.slice(start).join("."));
    if (exact) matches.add(exact);
  }
  const owner = parts[base];
  if (!owner || opaque(owner) || hostedSites.has(parts.slice(base).join("."))) return;
  const subject = labels.get(owner);
  if (subject) matches.add(subject);
}

// Treat addresses, identifiers and query-like tokens as hard boundaries.
// Removing them with a space could join words into a fabricated phrase.
function safeTitle(bookmark: Pick<ManagerBookmark, "title" | "url" | "host">): string {
  const title = bookmark.title.trim();
  // Browser fallbacks can echo a bare domain or a local path with spaces.
  // Only the parsed address should contribute hostname or path evidence.
  if (title === bookmark.url || title.toLowerCase() === bookmark.host) return "";
  if (/^(?:[\w+.-]+:[/\\]|[/\\]{2}|(?:javascript|data|mailto):)/iu.test(title)) return "";
  const sensitive = /[@?=%/\\]|[#:]\S|\bwww\./iu;
  if (!sensitive.test(title)) return title;
  return title.replace(/\S+/gu, (word) => (sensitive.test(word) ? "\n" : word));
}

function matchPath(address: URL, matches: Set<Topic>, match: ReturnType<typeof compileMatcher>) {
  for (const text of pathParts(address.pathname) ?? []) {
    match(matches, text);
    if (/[-_]/u.test(text)) match(matches, text.replace(/[-_]+/gu, " "));
  }
}

function hasTopics(bookmark: ManagerBookmark): boolean {
  return !!(
    bookmark.topicNames ||
    bookmark.directTopicNames ||
    bookmark.namingTopicNames ||
    bookmark.topicTerms
  );
}

function withoutTopics(bookmark: ManagerBookmark): ManagerBookmark {
  if (!hasTopics(bookmark)) return bookmark;
  const clean = { ...bookmark };
  delete clean.topicNames;
  delete clean.namingTopicNames;
  delete clean.directTopicNames;
  delete clean.topicTerms;
  return clean;
}

/** Derive search-only evidence from the current snapshot. No changes to user
 * tags, folder context, native bookmarks or the topic catalog. */
export function withTopics(
  bookmarks: ManagerBookmark[],
  topics: readonly Topic[],
): ManagerBookmark[] {
  if (!topics.length) {
    return bookmarks.some(hasTopics) ? bookmarks.map(withoutTopics) : bookmarks;
  }
  const match = compileMatcher(topics);
  const byName = new Map(topics.map((topic) => [topicKey(topic.name), topic]));
  const byLabel = new Map(byName);
  for (const topic of topics) {
    for (const alias of topic.aliases) byLabel.set(topicKey(alias), topic);
  }
  const parents = new Map(
    topics.map((t) => [t, t.parent ? byName.get(topicKey(t.parent)) : undefined]),
  );
  const labels = new Map(topics.map((topic) => [topic, searchLabels(topic)]));
  // Share the often identical label expansions of bookmarks in one folder.
  const expansions = new Map<string, string>();

  return bookmarks.map((bookmark) => {
    const matches = new Set<Topic>();
    const address = webAddress(bookmark.url);
    if (address) match(matches, safeTitle(bookmark));
    for (const tag of bookmark.tags ?? []) match(matches, tag);
    if (address) matchHost(address, matches, byLabel);
    const namingTopicNames = Array.from(matches, (topic) => topic.name);

    // This next layer can improve recall, but it must never propose native
    // folder names based on private text or arbitrary path components.
    match(matches, bookmark.note);
    match(matches, bookmark.pageMeta);
    if (address) matchPath(address, matches, match);
    const directTopicNames = Array.from(matches, (topic) => topic.name);

    const folders = bookmark.folderNames ?? bookmark.folderPath.split(" / ");
    for (const folder of folders) match(matches, folder);
    if (bookmark.folderName !== folders.at(-1)) match(matches, bookmark.folderName);
    match(matches, bookmark.folderContext);
    if (!matches.size) return withoutTopics(bookmark);

    // Set visits appended ancestors once, even for a shared parent or cycle.
    // Never search generated aliases again or traverse to children.
    for (const topic of matches) {
      const parent = parents.get(topic);
      if (parent) matches.add(parent);
    }
    const topicNames = Array.from(matches, (topic) => topic.name);
    const key = topicNames.join("\n");
    let topicTerms = expansions.get(key);
    if (!topicTerms) {
      topicTerms = Array.from(matches, (topic) => labels.get(topic)).join("\n");
      if (expansions.size < 512) expansions.set(key, topicTerms);
    }
    return { ...bookmark, namingTopicNames, directTopicNames, topicNames, topicTerms };
  });
}
