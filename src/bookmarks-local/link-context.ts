import type { ManagerBookmark } from "../lib/bookmarks/search";
import { softwareDesignEvidence, softwareDesignTopics } from "../lib/bookmarks/software-design";
import { topicKey } from "../lib/bookmarks/topic-catalog";
import { nodeChain, TOPIC_LEXICON } from "../shared/bookmarks";
import { searchHints } from "./search-hints";
import { eligibleSaveUrl, suggestionTitle } from "./suggestions/eligibility";

// A single link lacks the corroboration of a folder full of similar pages.
// Common words, hosting platforms and ambiguous abbreviations need more
// evidence than one occurrence to justify expanding a search.
const weak = new Set(
  (
    "next go node express compose spring rust swift helm prompt pip cargo portfolio regression " +
    "lambda github gitlab notion obsidian flask apollo stocks rails ruby react ionic torch " +
    "claude gemini campaign budget savings dataset ml bash kafka pandas mongo java angular " +
    "python vue svelte azure sass tailwind"
  ).split(" "),
);
const technical =
  /\b(?:api|apps?|components?|framework|hooks?|jsx|coding|programming|sdk|library|tutorials?|runtime|docs|documentation|native|developer|reference|router|v?\d+\.\d+)\b/u;
const versioned = /^(?:react|python|vue|angular|svelte|swift|java)\s+v?\d+\b/u;

// Compile once. Every value that reaches a chip or the search index comes
// from the bundled vocabulary, never from an arbitrary word in a page title.
const subjects = new Map<string, string>();
const chains = new Map<string, string[]>();
const phrases = new Map<string, string>();
for (const [name, parent, alias] of softwareDesignTopics) chains.set(name, [name, alias, parent]);
for (const { topic, keywords } of TOPIC_LEXICON) {
  chains.set(topic, nodeChain(topic).slice(0, 4));
  for (const key of [topic.toLowerCase(), ...keywords]) {
    if (key.includes(" ")) phrases.set(" " + key + " ", topic);
    else subjects.set(key, topic);
  }
}

// Keep title evidence for a new catalog distinct from exact matching
// against a vocabulary that the user has explicitly approved.
export function topicEvidenceTitle(text: string): string {
  const title = text.toLowerCase();
  if (technical.test(title) || versioned.test(title)) return text;
  return text.replace(/[\p{L}\p{M}\p{N}]+(?:\.[\p{L}\p{M}\p{N}]+)*/gu, (word) =>
    weak.has(word.toLowerCase()) && title.trim() !== word.toLowerCase() ? "\n" : word,
  );
}

function hostSubject(url: string): string | undefined {
  const host = new URL(url).hostname.replace(/\.$/u, "");
  // Ignore project/tenant subdomains and the TLD. A few official domains
  // identify subjects whose names alone would be ambiguous in a headline.
  const word = host.split(".").at(-2)!;
  if (
    weak.has(word) &&
    !/(?:^|\.)(?:react\.dev|python\.org|swift\.org|svelte\.dev|angular\.dev|java\.com)$/u.test(host)
  )
    return undefined;
  return subjects.get(word);
}

function subject(bookmark: ManagerBookmark): string[] | undefined {
  if (!eligibleSaveUrl(bookmark.url)) return;
  const title = suggestionTitle(bookmark.title)
    .replace(/\S*[@?=#%/\\]\S*/gu, " ")
    .toLowerCase();
  const words = title.match(/[\p{L}\p{M}\p{N}]+(?:\.[\p{L}\p{M}\p{N}]+)*/gu) ?? [];
  const { topics: matches } = softwareDesignEvidence(bookmark.title);
  const text = " " + words.join(" ") + " ";
  for (const [phrase, topic] of phrases) if (text.includes(phrase)) matches.add(topic);
  for (const word of words) {
    const topic = subjects.get(word.replace(/\.js$/u, "js"));
    if (!topic) continue;
    if (
      weak.has(word) &&
      !(word === topic.toLowerCase() && (technical.test(title) || versioned.test(title)))
    )
      continue;
    matches.add(topic);
  }
  const host = hostSubject(bookmark.url);
  if (host) matches.add(host);
  // Resolve parent/child evidence to the narrower subject. Never pick a
  // winner between unrelated subjects just because it appeared first.
  for (const topic of matches) {
    const labels = chains.get(topic)!;
    if (matches.size === 1 || [...matches].every((candidate) => labels.includes(candidate)))
      return labels;
  }
  return undefined;
}

function withoutSuggestions(bookmark: ManagerBookmark): ManagerBookmark {
  if (!bookmark.suggestedKeywords?.length) return bookmark;
  const clean = { ...bookmark };
  delete clean.suggestedKeywords;
  // A fresh direct match replaces the whole index, including any former
  // suggestion now defined as a personal alias. Only strip our own suffix.
  if (clean.directTopicNames?.length) return clean;
  const previous = bookmark.suggestedKeywords.map(topicKey).join("\n");
  if (clean.topicTerms === previous) delete clean.topicTerms;
  else if (clean.topicTerms?.endsWith("\n" + previous)) {
    clean.topicTerms = clean.topicTerms.slice(0, -previous.length - 1);
  }
  return clean;
}

/** Add low-weight search context to a snapshot after personal topic matching.
 * Derived labels do not become tags, user topics, or inputs to folder moves. */
export function withLinkContext(bookmarks: ManagerBookmark[]): ManagerBookmark[] {
  return bookmarks.map((original) => {
    const bookmark = withoutSuggestions(original);
    if (bookmark.directTopicNames?.length) return bookmark;
    const labels = subject(bookmark) ?? searchHints(bookmark);
    if (!labels) return bookmark;
    const terms = new Set(bookmark.topicTerms?.split("\n"));
    const suggestedKeywords = labels.filter((label) => !terms.has(topicKey(label)));
    if (!suggestedKeywords.length) return bookmark;
    for (const label of suggestedKeywords) terms.add(topicKey(label));
    return { ...bookmark, suggestedKeywords, topicTerms: [...terms].join("\n") };
  });
}
