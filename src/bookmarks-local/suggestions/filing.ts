import type { ManagerData, ManagerFolder } from "../../lib/bookmarks/manager";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import {
  anchorFolder,
  deriveBookmarkContext,
  nodeChain,
  normalizeFolderName,
  tokenize,
  type FilingRule,
} from "../../shared/bookmarks";
import { pageContext } from "./context";
import { eligibleDestination } from "./eligibility";
import {
  byName,
  chooseVote,
  folderRoots,
  historyWords,
  learnedSuggestion,
  recordName,
  resolveTopic,
  type FolderSuggestion,
} from "./rank";

// Stop on broad signals instead of sampling an arbitrary subset of folders.
const MAX_MATCHES = 64;

interface Page {
  folder: ManagerFolder;
  signals: Set<string>;
}

function scopeIndex() {
  return {
    names: new Map<string, ManagerFolder | null>(),
    labels: new Map<string, Set<ManagerFolder>>(),
    keywords: new Map<string, Set<ManagerFolder>>(),
    pages: new Map<string, Page | null>(),
    counts: new Map<string, Map<ManagerFolder, number>>(),
  };
}
type Scope = ReturnType<typeof scopeIndex>;

function add(index: Map<string, Set<ManagerFolder>>, key: string, folder: ManagerFolder) {
  const bucket = index.get(key) ?? new Set();
  if (bucket.size <= MAX_MATCHES) bucket.add(folder);
  index.set(key, bucket);
}

function evidence(bookmark: ManagerBookmark) {
  const page = pageContext(bookmark);
  if (!page) return;
  const context = deriveBookmarkContext(page.title, bookmark.url);
  const topic = resolveTopic(context, page.terms);
  const signals = [page.host, ...(topic ? [topic] : historyWords(page.titleTerms))];
  return { context, topic, signals, page };
}

function match(
  index: Scope,
  bookmark: ManagerBookmark,
  rules: readonly FilingRule[],
): FolderSuggestion | null {
  const item = evidence(bookmark);
  if (!item) return null;
  const { context, topic, signals, page } = item;
  const learned = learnedSuggestion(context, index.names, bookmark.parentId, rules);
  if (learned) return learned === "blocked" ? null : learned;

  // Count each canonical page once and subtract every copy of the page under review.
  const self = index.pages.get(page.key);
  const votes = new Map<string, Map<ManagerFolder, number>>();
  for (const signal of signals) {
    const counts = index.counts.get(signal);
    if (!counts) continue;
    if (counts.size > MAX_MATCHES) return null;
    const other = new Map(counts);
    if (self?.signals.has(signal)) other.set(self.folder, other.get(self.folder)! - 1);
    votes.set(signal, other);
  }
  const vote = chooseVote(votes, page.host);
  if (vote) return vote === "ambiguous" ? null : vote;

  let keyword: FolderSuggestion | undefined;
  for (const term of historyWords(page.terms)) {
    const matches = index.keywords.get(term);
    if (!matches) continue;
    if (matches.size !== 1) return null;
    const [destination] = matches;
    if (!destination || (keyword && keyword.destination !== destination)) return null;
    keyword = { destination, reason: "keywords", evidence: term, count: 1, score: 1 };
  }
  // The shared name matcher permits prefixes at least three characters long.
  // Retrieve all possible matches, then let it enforce coverage and ambiguity.
  const keys = context.tokens.map((word) => word.slice(0, 3));
  if (topic) keys.push(...nodeChain(topic).map((node) => "#" + node));
  const candidates = new Set<ManagerFolder>();
  for (const key of keys) {
    for (const folder of index.labels.get(key) ?? []) {
      candidates.add(folder);
      if (candidates.size > MAX_MATCHES) return null;
    }
  }
  const named = byName([...candidates], context, topic);
  if (keyword && named && keyword.destination !== named.destination) return null;
  return keyword ?? named;
}

/** Bulk review shares the save ranker's decision policies. Index one snapshot
 * per permanent root, with checkpoints during both indexing and matching.
 * The query limits the reviewed pages, never the evidence for each decision. */
export function* filingMatches(
  data: ManagerData,
  focused: readonly ManagerBookmark[],
  rules: readonly FilingRule[],
  accept: (bookmark: ManagerBookmark, suggestion: FolderSuggestion) => void,
): Generator<void> {
  const roots = folderRoots(data.folders);
  const folders = new Map(data.folders.map((folder) => [folder.id, folder]));
  const scopes = new Map<string, Scope>();
  const scope = (id: string) => scopes.get(roots.get(id) ?? "");
  let work = 0;
  for (const folder of data.folders) {
    if (++work % 128 === 0) yield;
    const root = roots.get(folder.id);
    if (!root || !eligibleDestination(folder)) continue;
    const index = scopes.get(root) ?? scopeIndex();
    scopes.set(root, index);
    recordName(index.names, folder);
    for (const token of tokenize(folder.name)) add(index.labels, token.slice(0, 3), folder);
    const anchor = anchorFolder(folder.name);
    if (anchor) add(index.labels, "#" + anchor, folder);
  }

  for (const bookmark of data.bookmarks) {
    if (++work % 128 === 0) yield;
    const index = scope(bookmark.parentId);
    const folder = folders.get(bookmark.parentId);
    if (!index || !folder || !eligibleDestination(folder)) continue;
    const item = evidence(bookmark);
    if (!item) continue;
    if (bookmark.folderContext) {
      for (const word of tokenize(bookmark.folderContext)) add(index.keywords, word, folder);
    }
    const key = item.page.key;
    const prior = index.pages.get(key);
    if (prior === null) continue;
    if (prior && prior.folder !== folder) {
      index.pages.set(key, null);
      continue;
    }
    const signals = prior?.signals ?? new Set<string>();
    for (const signal of item.signals) signals.add(signal);
    index.pages.set(key, { folder, signals });
  }

  for (const index of scopes.values()) {
    for (const page of index.pages.values()) {
      if (++work % 512 === 0) yield;
      if (!page) continue;
      for (const key of page.signals) {
        const counts = index.counts.get(key) ?? new Map<ManagerFolder, number>();
        if (counts.size <= MAX_MATCHES) counts.set(page.folder, (counts.get(page.folder) ?? 0) + 1);
        index.counts.set(key, counts);
      }
    }
  }

  for (const bookmark of focused) {
    if (++work % 64 === 0) yield;
    const index = scope(bookmark.parentId);
    if (!index) continue;
    const choice = match(index, bookmark, rules);
    if (!choice || choice.destination.id === bookmark.parentId) continue;
    if (index.names.get(normalizeFolderName(choice.destination.name)) !== choice.destination)
      continue;
    accept(bookmark, choice);
  }
}
