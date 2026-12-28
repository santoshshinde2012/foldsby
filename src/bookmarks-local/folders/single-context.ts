import { normalizeFolderName, tokenize, TOPIC_LEXICON } from "../../shared/bookmarks";
import { keywordPhrases, supportedKeywords } from "../suggestions/keyword-evidence";
import type { CleanupProfile } from "./cleanup-signals";
import type { SingleSignals } from "./single-signals";
import {
  parentTopic,
  destinationLabel,
  matchingChannels,
  pageWords,
  subjectOf,
  usefulWord,
  type Clue,
  type Subject,
} from "./single-topics";

export interface ContextMove {
  kind: "single";
  reason: "context" | "evidence";
  source: string;
  target: string;
  clues: Clue[];
}
export interface Candidate {
  profile: CleanupProfile;
  topic: Subject | undefined;
  page: SingleSignals;
  words: Set<string>;
  wrapOnly?: true;
}

const placeholder =
  /^(?:new folder|folder|links?|bookmarks?|unsorted|misc(?:ellaneous)?|other|temp(?:orary)?|untitled|saved|resources?|reading material)$/iu;
const sensitive = new Set(
  tokenize(
    "login password logout signin dashboard staging credential authentication payment checkout sign-in",
  ),
);
const key = (name: string) =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s._-]+/gu, "");
function siteLabel(label: string, page: SingleSignals) {
  const name = key(label);
  return (
    name.length >= 3 &&
    (name === key(page.domain) ||
      page.domain
        .split(".")
        .slice(0, -1)
        .some((part) => name === key(part) || name + "s" === key(part)))
  );
}

// A matching URL does not authorize dismantling a project or personal filing
// system. Only site-named or explicitly generic leaves need a new subject.
const project = /\b(?:client|team|personal|project|account|archive|work|customer|prod|staging)\b/iu;
export function canReviewSingle({ folder, page }: CleanupProfile) {
  return (
    !!page &&
    (!page.title.has("admin") || page.title.has("template")) &&
    !project.test(folder.name) &&
    ![...page.title].some((word) => sensitive.has(word))
  );
}
// Numeric project identifiers are private labels. Only exact numbered
// terms from the shared subject vocabulary can qualify as technology names.
const numberedTerms = new Map(
  TOPIC_LEXICON.flatMap(({ topic, keywords }) =>
    keywords.filter((word) => /\d/u.test(word)).map((word) => [word, topic] as const),
  ),
);
function candidate(profile: CleanupProfile): Candidate | undefined {
  const { page, folder } = profile;
  if (!page || folder.count !== 1) return;
  const topic = subjectOf(page);
  const result = { profile, page, topic, words: pageWords(page) };
  if (placeholder.test(folder.name.trim()) || siteLabel(folder.name, page)) return result;

  // A short, independently corroborated label can travel intact inside a
  // collection. Never turn that extra evidence into a page move.
  if (
    !topic ||
    page.redactedPath ||
    !topic.clues.includes("title") ||
    topic.clues.length < 2 ||
    /[+#]/u.test(folder.name) ||
    (/\p{N}/u.test(folder.name) &&
      numberedTerms.get(folder.name.trim().toLowerCase()) !== topic.name)
  )
    return;
  const words = tokenize(folder.name);
  if (
    !words.length ||
    words.length > 3 ||
    words.some((w) => !page.title.has(w) && !page.host.has(w))
  )
    return;
  const subject = tokenize(topic.name);
  if (!words.some((w) => subject.includes(w) || page.host.has(w))) return;
  return { ...result, wrapOnly: true };
}

const genericDestination =
  /^(?:new folder|links?|resources?|workshop|research|learning|reading material|study|reference|library|articles?|tutorials?|guides?|tools?|documentation|books?|docs?|references?|notes?|collection|projects?)$/iu;
function destination(profile: CleanupProfile, context: string | undefined) {
  const { folder, evidence, urls } = profile;
  const common = new Set<string>();
  for (const [word, n] of evidence ?? []) if (n >= 2 && n * 3 >= urls.size * 2) common.add(word);
  const phrases = keywordPhrases(context ?? "");
  const keywords = new Set(phrases.flat().filter(usefulWord));
  const label = tokenize(folder.name);
  const named = new Set(label.filter(usefulWord));
  return {
    profile,
    keywords,
    phrases,
    subject: profile.page && folder.totalCount === 1 ? subjectOf(profile.page)?.name : undefined,
    named,
    common,
    label: normalizeFolderName(destinationLabel(folder.name)),
    generic: genericDestination.test(folder.name.trim()),
  };
}
type Destination = ReturnType<typeof destination>;
function matches(words: ReadonlySet<string>, keys: ReadonlySet<string>) {
  return [...words].filter((k) => keys.has(k));
}

function rank(source: Candidate, d: Destination, evidence: ReadonlySet<string>) {
  const { page, profile: p, words, topic } = source;
  const a = p.folder,
    b = d.profile.folder;
  if (a.id === b.id || a.syncing !== b.syncing || d.profile.urls.has(p.urls.values().next().value!))
    return;
  const keyword = matches(words, supportedKeywords(d.phrases, evidence));
  const named = matches(words, d.named);
  const recurring = matches(words, d.common);
  const exact = !!topic && key(destinationLabel(b.name)) === key(topic.name);
  const broader =
    !!topic &&
    topic.clues.includes("title") &&
    topic.clues.length > 1 &&
    parentTopic(topic.name) === destinationLabel(b.name);
  const fullName = named.length > 0 && named.length === d.named.size;
  const clues = new Set<Clue>();
  const supporting = new Set([...keyword, ...recurring, ...(fullName ? named : [])]);
  const fields = matchingChannels(page, supporting);
  const strong = fields.length >= 2 || (fields.includes("title") && supporting.size >= 2);
  // A new keyword on one page cannot establish a whole collection.
  // Require a shared subject or multiple matching words before retiring
  // another folder, even if a broad term repeats in both title and path.
  const loneTarget = b.totalCount === 1 && b.count === 1;
  const agreed = topic && d.subject === topic.name;
  const explicit =
    keyword.length > 0 && strong && (!loneTarget || !!agreed || supporting.size >= 2);
  const label =
    exact ||
    broader ||
    (fullName &&
      strong &&
      !d.generic &&
      (named.length > 1 || named.some((word) => d.common.has(word))));
  // An opaque sibling needs stronger evidence than a generic collection.
  // Only accept repeated content corroborated by the title and path, or
  // the same specific route across distinct pages of a single host.
  const target = d.profile;
  const compatible =
    !p.topics.size ||
    !target.topics.size ||
    [...p.topics.keys()].some((subject) => target.topics.has(subject));
  const route = p.routes?.keys().next().value;
  const pathHits = route ? (target.routes?.get(route) ?? 0) : 0;
  const repeatedPath = pathHits >= 2 && pathHits * 3 >= target.urls.size * 2;
  const repeatedTitle =
    recurring.filter((word) => page.title.has(word)).length >= 2 &&
    recurring.some((word) => page.path.has(word));
  const local =
    recurring.length >= 2 && compatible && ((d.generic && strong) || repeatedPath || repeatedTitle);
  if (!explicit && !label && !local) return;
  if (!explicit && !b.count && b.totalCount === 0) return;
  if (project.test(b.name) || (/[+#\p{N}]/u.test(b.name) && !exact)) return;
  if (exact && !topic.clues.includes("title") && !strong) return;
  if (exact && destinationLabel(b.name) !== b.name && topic.clues.length < 2 && !strong) return;
  if (!exact && !broader && !fields.includes("title") && !fields.includes("path")) return;
  if ((exact || broader) && topic) for (const hint of topic.clues) clues.add(hint);
  for (const field of fields) clues.add(field);
  if (keyword.length) clues.add("keyword");
  if (label) clues.add("folder");
  if (recurring.length) clues.add("library");
  if (local && repeatedPath) clues.add("host");
  const score =
    (explicit ? 12 : 0) +
    (exact ? 9 : broader ? 4 : label ? 7 : 0) +
    (local ? 5 : 0) +
    Math.min(3, keyword.length + recurring.length);
  const row: ContextMove = {
    kind: "single",
    reason: explicit || label ? "context" : "evidence",
    source: a.id,
    target: b.id,
    clues: [...clues],
  };
  return { score, row };
}

const bucketLimit = 32;
function scope(p: CleanupProfile) {
  return JSON.stringify([p.folder.parentId, p.folder.syncing]);
}
const siblingPage = (p: CleanupProfile, url: string) => scope(p) + url;

// Never scan every folder for every bookmark. Index only corroborated
// words, folder labels and explicit keywords within one sibling scope.
export async function contextualSingles(
  sources: readonly CleanupProfile[],
  destinations: readonly CleanupProfile[],
  contexts: ReadonlyMap<string, string>,
  checkpoint?: () => Promise<void>,
) {
  const byId = new Map<string, Destination>();
  const index = new Map<string, Destination[] | null>();
  const duplicate = new Set<string>();
  const seen = new Set<string>();
  for (const [i, p] of destinations.entries()) {
    if (checkpoint && i % 128 === 0) await checkpoint();
    const d = destination(p, contexts.get(p.folder.id));
    byId.set(p.folder.id, d);
    const prefix = scope(p);
    for (const url of p.urls) {
      const id = prefix + url;
      if (seen.has(id)) duplicate.add(id);
      seen.add(id);
    }
    const keys = new Set([...d.keywords, ...d.common, ...d.named, "=" + d.label]);
    for (const word of keys) {
      const id = prefix + word,
        group = index.get(id);
      if (group === undefined) index.set(id, [d]);
      else if (group?.length === bucketLimit) index.set(id, null);
      else group?.push(d);
    }
  }
  const winners: ContextMove[] = [];
  const fallback: CleanupProfile[] = [];
  const unplaced: Candidate[] = [];
  const targets = new Set<string>();
  for (const [i, p] of sources.entries()) {
    if (checkpoint && i % 64 === 0) await checkpoint();
    const src = candidate(p);
    if (duplicate.has(siblingPage(p, p.urls.values().next().value!))) continue;
    if (!src || src.wrapOnly) fallback.push(p);
    if (!src) continue;
    const choices = new Set<Destination>();
    const parent = byId.get(p.folder.parentId);
    if (parent) choices.add(parent);
    const prefix = scope(p);
    const keys = [...src.words];
    if (src.topic) {
      keys.push("=" + normalizeFolderName(src.topic.name));
      const parentName = parentTopic(src.topic.name);
      if (parentName) keys.push("=" + normalizeFolderName(parentName));
    }
    let crowded = false;
    for (const token of keys) {
      const bucket = index.get(prefix + token);
      if (bucket === null) {
        crowded = true;
        break;
      }
      for (const d of bucket ?? []) choices.add(d);
    }
    if (crowded) continue;
    const evidence = new Set([...src.page.title, ...src.page.path, ...src.page.host]);
    let best: ReturnType<typeof rank>;
    let second = 0;
    for (const d of choices) {
      const match = rank(src, d, evidence);
      if (!match) continue;
      if (!best || match.score > best.score) {
        second = best?.score ?? 0;
        best = match;
      } else second = Math.max(second, match.score);
    }
    if (!best) {
      unplaced.push(src);
      if (!src.wrapOnly) fallback.push(p);
    } else if (!src.wrapOnly && best.score - second >= 2) {
      winners.push(best.row);
      targets.add(best.row.target);
    }
  }
  return {
    fallback: fallback.filter((p) => !targets.has(p.folder.id)),
    moves: winners.filter((row) => !targets.has(row.source)),
    unplaced: unplaced.filter((src) => !targets.has(src.profile.folder.id)),
  };
}
