import type { ManagerData, ManagerFolder } from "../../lib/bookmarks/manager";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import {
  anchorFolder,
  deriveBookmarkContext,
  folderCoverage,
  nodeChain,
  normalizeFolderName,
  tokenize,
  type FilingRule,
} from "../../shared/bookmarks";
import { pageContext } from "./context";
import { keywordPhrases, supportedKeywords } from "./keyword-evidence";
import { eligibleDestination } from "./eligibility";
import { canSuggestFrom, withinSource } from "./filing-source";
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
    phrases: new Map<ManagerFolder, string[][]>(),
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
  item: NonNullable<ReturnType<typeof evidence>>,
  rules: readonly FilingRule[],
): FolderSuggestion | null {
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
  const words = new Set(page.terms);
  const checked = new Map<ManagerFolder, Set<string>>();
  for (const term of historyWords(page.terms)) {
    const matches = index.keywords.get(term);
    if (!matches) continue;
    if (matches.size > MAX_MATCHES) return null;
    for (const destination of matches) {
      if (!checked.has(destination)) {
        if (checked.size >= MAX_MATCHES) return null;
        checked.set(destination, supportedKeywords(index.phrases.get(destination)!, words));
      }
      if (!checked.get(destination)!.has(term)) continue;
      if (keyword && keyword.destination !== destination) return null;
      keyword = { destination, reason: "keywords", evidence: term, count: 1, score: 1 };
    }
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
  // Above the history limit, inspect only these unfiltered rows for matches.
  limitedScan?: readonly ManagerBookmark[],
): Generator<void> {
  const roots = folderRoots(data.folders);
  const folders = new Map(data.folders.map((folder) => [folder.id, folder]));
  const scopes = new Map<string, Scope>();
  const parents = new Set<string>();
  const scope = (id: string) => scopes.get(roots.get(id) ?? "");
  let work = 0;
  for (const folder of data.folders) {
    if (++work % 128 === 0) yield;
    parents.add(folder.parentId);
    const root = roots.get(folder.id);
    if (!root || !eligibleDestination(folder)) continue;
    const index = scopes.get(root) ?? scopeIndex();
    scopes.set(root, index);
    recordName(index.names, folder);
    for (const token of tokenize(folder.name)) add(index.labels, token.slice(0, 3), folder);
    const anchor = anchorFolder(folder.name);
    if (anchor) add(index.labels, "#" + anchor, folder);
  }

  // Retention counts native IDs, including private pages and duplicate URLs.
  // The history index below counts only distinct eligible URLs.
  const visible = new Set(focused.map((item) => item.id));
  const members = new Map<string, Map<string, ManagerBookmark>>();
  for (const row of focused) {
    if (!members.has(row.parentId)) members.set(row.parentId, new Map());
  }
  const allowed = limitedScan && new Set(limitedScan.map((row) => row.id));
  const incomplete = new Set<string>();
  const hasNestedPages = new Set<string>();
  for (const bookmark of data.bookmarks) {
    if (++work % 128 === 0) yield;
    if (allowed && !allowed.has(bookmark.id)) incomplete.add(bookmark.parentId);
    else members.get(bookmark.parentId)?.set(bookmark.id, bookmark);
    let ancestor = folders.get(bookmark.parentId)?.parentId;
    while (ancestor && !hasNestedPages.has(ancestor)) {
      hasNestedPages.add(ancestor);
      ancestor = folders.get(ancestor)?.parentId;
    }
    if (limitedScan) continue;
    const index = scope(bookmark.parentId);
    const folder = folders.get(bookmark.parentId);
    if (!index || !folder || !eligibleDestination(folder)) continue;
    const item = evidence(bookmark);
    if (!item) continue;
    if (bookmark.folderContext && !index.phrases.has(folder)) {
      const phrases = keywordPhrases(bookmark.folderContext);
      index.phrases.set(folder, phrases);
      for (const word of phrases.flat()) add(index.keywords, word, folder);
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

  // Only the deepest populated sources need to retain a direct bookmark.
  // By induction that also protects their ancestors, without depending on
  // any incoming suggestion being accepted. Empty branches do not count.
  const proposals = new Map<string, FolderSuggestion>();
  for (const [id, rows] of members) {
    const source = folders.get(id);
    const index = scope(id);
    if (!index || !source) continue;
    let needsAnchor = source.depth > 0 && !hasNestedPages.has(id);
    // An incomplete source cannot supply a stable anchor across two scopes.
    if (needsAnchor && incomplete.has(id)) continue;
    const canLeave = !needsAnchor || canSuggestFrom({ ...source, totalCount: rows.size });
    const hasChildren = parents.has(id);
    if (!canLeave && !hasChildren) continue;
    const keep = new Set<string>();
    let bestFit = -1;
    for (const bookmark of rows.values()) {
      if (++work % 64 === 0) yield;
      if (!needsAnchor && !visible.has(bookmark.id)) continue;
      const item = evidence(bookmark);
      const choice = item && match(index, bookmark, item, rules);
      if (
        !choice ||
        choice.destination.id === id ||
        index.names.get(normalizeFolderName(choice.destination.name)) !== choice.destination
      ) {
        needsAnchor = false;
        continue;
      }
      if (needsAnchor && hasChildren && withinSource(id, choice.destination, folders))
        needsAnchor = false;
      if (needsAnchor) {
        if (!canLeave) continue;
        // All moves could be approved, even across complementary filters.
        // Retain the closest fit to the current name and abstain on ties.
        const fit = folderCoverage(item.context, source.name);
        if (fit > bestFit) {
          bestFit = fit;
          keep.clear();
        }
        if (fit === bestFit) keep.add(bookmark.id);
      }
      if (visible.has(bookmark.id)) proposals.set(bookmark.id, choice);
    }
    if (needsAnchor) for (const key of keep) proposals.delete(key);
  }

  // Keep search order and apply presentation limits only after retention.
  for (const bookmark of focused) {
    if (++work % 512 === 0) yield;
    const choice = proposals.get(bookmark.id);
    if (!choice) continue;
    proposals.delete(bookmark.id);
    accept(bookmark, choice);
  }
}
