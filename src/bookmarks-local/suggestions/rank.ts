import { canonicalBookmarkUrl } from "../../lib/bookmarks/dupes";
import type { ManagerData, ManagerFolder } from "../../lib/bookmarks/manager";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import {
  anchorFolder,
  deriveBookmarkContext,
  deriveTopicFolder,
  fitsFolderName,
  folderCoverage,
  matchFilingMemory,
  nodeChain,
  normalizeFolderName,
  tokenize,
  type BookmarkContext,
  type FilingRule,
} from "../../shared/bookmarks";
import { pageContext, routeKey, pathPrefix } from "./context";
import { eligibleDestination, eligibleSaveUrl, suggestionTitle } from "./eligibility";
import { bm25, buildLibraryIndex, type FolderProfile, type LibraryIndex } from "./profile";
import {
  contentsSupportTopic,
  everydayTopic,
  folderFitsEveryday,
  isAmbiguousTerm,
  isRankStop,
  sameScript,
  scriptAffinity,
  topicKeywords,
  weakFinanceHit,
  weakTechHit,
} from "./topics";

export type SuggestionReason =
  "learned" | "site" | "topic" | "name" | "content" | "path" | "keywords";

export interface FolderSuggestion {
  destination: ManagerFolder;
  reason: SuggestionReason;
  evidence: string;
  count: number;
  score: number;
}

export type RankedFolder = FolderSuggestion;

const MIN_SCORE = 1.35;
const MIN_MARGIN = 0.35;
const GENERIC = new Set(
  tokenize(
    "guide tutorial overview reference article documentation docs blog introduction with from this that home page site basic notes note week weekend item",
  ),
);

function topicTerms(topic: string | undefined): Set<string> {
  return topicKeywords(topic);
}

function distinctive(index: LibraryIndex, term: string): boolean {
  const df = index.df.get(term) ?? 0;
  return df > 0 && df * 2 <= Math.max(2, index.folders);
}

export function resolveTopic(
  context: BookmarkContext,
  terms: readonly string[],
): string | undefined {
  const guessed = deriveTopicFolder(context)?.name;
  const tech = guessed && weakTechHit(guessed, terms) ? undefined : guessed;
  const everyday = everydayTopic(terms);
  if (
    (tech === "Personal Finance" || tech === "Investing") &&
    weakFinanceHit(terms) &&
    everyday &&
    everyday !== tech
  ) {
    return everyday;
  }
  if ((tech === "Personal Finance" || tech === "Investing") && weakFinanceHit(terms) && !everyday) {
    return undefined;
  }
  return tech ?? everyday;
}

export function historyWords(terms: readonly string[]) {
  return new Set(
    terms.filter(
      (word) =>
        !GENERIC.has(word) &&
        !isRankStop(word) &&
        !isAmbiguousTerm(word) &&
        /\p{L}/u.test(word) &&
        (word.length >= 4 || /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word)),
    ),
  );
}

interface PageVote {
  folder: ManagerFolder;
  signals: Set<string>;
}

/** Distinct canonical pages vote once. A page saved in two folders is disputed. */
function history(
  bookmark: ManagerBookmark,
  bookmarks: readonly ManagerBookmark[],
  destinations: ReadonlyMap<string, ManagerFolder>,
  context: BookmarkContext,
  topic: string | undefined,
): FolderSuggestion | null | "ambiguous" {
  const words = topic ? topicTerms(topic) : historyWords(tokenize(suggestionTitle(bookmark.title)));
  const seed = canonicalBookmarkUrl(bookmark.url);
  const pages = new Map<string, PageVote | null>();
  for (const row of bookmarks) {
    const folder = destinations.get(row.parentId);
    if (!folder || row.id === bookmark.id || !eligibleSaveUrl(row.url)) continue;
    const key = canonicalBookmarkUrl(row.url);
    if (key === seed) continue;
    const previous = pages.get(key);
    if (previous === null) continue;
    if (previous && previous.folder !== folder) {
      pages.set(key, null);
      continue;
    }
    const signals = previous?.signals ?? new Set<string>();
    if (row.host === context.host) signals.add(context.host);
    const extra = `${row.pageMeta ?? ""} ${(row.tags ?? []).join(" ")} ${row.note ?? ""}`;
    for (const word of tokenize(
      topic
        ? `${suggestionTitle(row.title)} ${row.host} ${extra}`
        : `${suggestionTitle(row.title)} ${extra}`,
    )) {
      if (words.has(word)) signals.add(topic ?? word);
    }
    pages.set(key, { folder, signals });
  }

  const votes = new Map<string, Map<ManagerFolder, number>>();
  for (const signal of [context.host, ...(topic ? [topic] : words)]) votes.set(signal, new Map());
  for (const page of pages.values()) {
    if (!page) continue;
    for (const signal of page.signals) {
      const counts = votes.get(signal);
      if (!counts) continue;
      counts.set(page.folder, (counts.get(page.folder) ?? 0) + 1);
    }
  }
  return chooseVote(votes, context.host);
}

export function chooseVote(votes: Map<string, Map<ManagerFolder, number>>, host: string) {
  let best: FolderSuggestion | null = null;
  let ambiguous = false;
  for (const [evidence, counts] of votes) {
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
    for (const [destination, count] of counts) {
      if (count < 2) continue;
      if (best && count === best.count) {
        if (best.destination !== destination || count * 2 <= total) ambiguous = true;
        continue;
      }
      if (!best || count > best.count) {
        ambiguous = count * 2 <= total;
        best = {
          destination,
          reason: evidence === host ? "site" : "topic",
          evidence,
          count,
          score: count,
        };
      }
    }
  }
  return ambiguous ? ("ambiguous" as const) : best;
}

export function byName(
  folders: ManagerFolder[],
  context: ReturnType<typeof deriveBookmarkContext>,
  topic: string | undefined,
): FolderSuggestion | null {
  const ranked = folders
    .filter((folder) => fitsFolderName(context, folder.name))
    .map((folder) => ({ folder, score: folderCoverage(context, folder.name) }))
    .sort((a, b) => b.score - a.score || (a.folder.id < b.folder.id ? -1 : 1));
  const first = ranked[0];
  if (first) {
    if (ranked[1] && first.score - ranked[1].score < MIN_MARGIN) return null;
    return {
      destination: first.folder,
      reason: "name",
      evidence: first.folder.name,
      count: 0,
      score: first.score,
    };
  }
  if (!topic) return null;
  for (const node of nodeChain(topic)) {
    const matches = folders.filter((folder) => anchorFolder(folder.name) === node);
    if (matches.length > 1) return null;
    if (matches[0])
      return {
        destination: matches[0],
        reason: "name",
        evidence: topic,
        count: 0,
        score: 0.7,
      };
  }
  return null;
}

function overlap(left: readonly string[], right: readonly string[]): string[] {
  const set = new Set(right);
  return [...new Set(left.filter((term) => set.has(term)))];
}

function scoreProfile(
  index: LibraryIndex,
  profile: FolderProfile,
  page: NonNullable<ReturnType<typeof pageContext>>,
  topic: string | undefined,
  context: ReturnType<typeof deriveBookmarkContext>,
): RankedFolder | null {
  const hostCount = profile.hosts.get(page.host) ?? 0;
  const hostOwners = index.hostFolders.get(page.host)?.size ?? 0;
  const prefix = pathPrefix(page.path);
  const pathCount = prefix ? (profile.prefixes.get(routeKey(page.host, prefix)) ?? 0) : 0;
  const lexical = bm25(index, profile, page.terms);
  const distinctiveTerms = page.terms.filter(
    (term) => !GENERIC.has(term) && !isRankStop(term) && term !== page.host.split(".")[0],
  );
  const nameHits = overlap(distinctiveTerms, profile.nameTerms);
  const keywordHits = overlap(distinctiveTerms, profile.keywordTerms).filter(
    (term) => distinctive(index, term) && !isAmbiguousTerm(term),
  );
  const topicHit =
    !!topic &&
    (anchorFolder(profile.folder.name) === topic ||
      folderFitsEveryday(profile.folder.name, topic) ||
      contentsSupportTopic(
        profile.pages.map((member) => member.terms),
        topic,
      ));

  let score = 0;
  score += Math.min(2.4, hostCount * 0.9);
  if (hostCount >= 1 && hostOwners === 1) score += 0.55;
  score += Math.min(1.4, pathCount * 0.7);
  const contentHits = distinctiveTerms.filter((term) => profile.tf.has(term));
  score += Math.min(2.2, lexical);
  score += nameHits.length ? 0.8 + folderCoverage(context, profile.folder.name) : 0;
  score += keywordHits.length ? 0.9 : 0;
  score += topicHit ? 1.05 : 0;
  if (topicHit) score += scriptAffinity(profile.folder.name, page.title) * 0.2;
  if (profile.newest > 0 && page.dateAdded > 0) {
    const ageDays = Math.max(0, page.dateAdded - profile.newest) / 86_400_000;
    score += Math.max(0, 0.2 - ageDays / 365);
  }
  if (profile.pages.length === 0 && !nameHits.length && !topicHit) return null;
  if (hostOwners > 1 && hostCount > 0 && hostCount * 2 <= hostOwners) return null;

  let reason: SuggestionReason = "content";
  let evidence = contentHits[0] ?? nameHits[0] ?? profile.folder.name;
  let count = profile.pages.length;
  if (pathCount >= 2) {
    reason = "path";
    evidence = prefix;
    count = pathCount;
  } else if (hostCount >= 2 || (hostCount === 1 && hostOwners === 1 && profile.pages.length >= 2)) {
    reason = "site";
    evidence = page.host;
    count = hostCount;
  } else if (keywordHits.length) {
    reason = "keywords";
    evidence = keywordHits[0]!;
    count = keywordHits.length;
  } else if (topicHit && topic) {
    reason = "topic";
    evidence = topic;
    count = Math.max(1, profile.pages.length);
  } else if (nameHits.length || fitsFolderName(context, profile.folder.name)) {
    reason = "name";
    evidence = profile.folder.name;
    count = nameHits.length;
  } else {
    // Common slugs such as /docs/getting-started occur on unrelated sites.
    // Require independent evidence from the content or distinctive hostname.
    if (contentHits.length < 2) return null;
    // Only the leading label distinguishes tenants on shared hosting.
    const direct = new Set([
      ...page.titleTerms,
      ...tokenize(page.host.split(".")[0]!).filter((term) => distinctive(index, term)),
      ...page.tagTerms,
      ...page.noteTerms,
      ...page.metaTerms,
    ]);
    const corroborated = contentHits.find((term) => direct.has(term));
    if (!corroborated) return null;
    evidence = corroborated;
  }

  return { destination: profile.folder, reason, evidence, count, score };
}

// Chrome's local roots may have the same sync state. Resolve each branch
// once, rejecting missing, protected or mixed-scope ancestors.
export function folderRoots(folders: readonly ManagerFolder[]) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const roots = new Map<string, string | undefined>();
  function root(folder: ManagerFolder): string | undefined {
    if (roots.has(folder.id)) return roots.get(folder.id);
    if (folder.unmodifiable || folder.folderType === "managed") return;
    if (folder.depth === 0) return folder.parentId === "0" ? folder.id : undefined;
    const parent = byId.get(folder.parentId);
    return parent && parent.depth === folder.depth - 1 && parent.syncing === folder.syncing
      ? root(parent)
      : undefined;
  }
  for (const folder of folders) roots.set(folder.id, root(folder));
  return roots;
}

export function recordName(names: Map<string, ManagerFolder | null>, folder: ManagerFolder) {
  const key = normalizeFolderName(folder.name);
  names.set(key, names.has(key) ? null : folder);
}

export function learnedSuggestion(
  context: BookmarkContext,
  names: ReadonlyMap<string, ManagerFolder | null>,
  sourceId: string,
  rules: readonly FilingRule[],
): FolderSuggestion | null | "blocked" {
  const learned = matchFilingMemory(context, rules);
  if (!learned) return null;
  const destination = names.get(normalizeFolderName(learned.rule.folderName));
  if (!destination || destination.id === sourceId) return "blocked";
  return {
    destination,
    reason: "learned",
    evidence: learned.rule.scope === "token" ? learned.rule.key : context.host,
    count: learned.rule.hits,
    score: learned.confidence,
  };
}

interface Ranking {
  ranked: RankedFolder[];
  choice?: RankedFolder;
}

// A taught rule or a verified majority has already passed its own decision
// policy. Only compare like-for-like profile scores against the runner-up.
function scoredRanking(ranked: RankedFolder[]): Ranking {
  const [first, second] = ranked;
  if (!first || first.score < MIN_SCORE || (second && first.score - second.score < MIN_MARGIN))
    return { ranked };
  return { ranked, choice: first };
}

function rank(bookmark: ManagerBookmark, data: ManagerData, rules: readonly FilingRule[]): Ranking {
  const source = data.folders.find((folder) => folder.id === bookmark.parentId);
  if (!source || !eligibleSaveUrl(bookmark.url)) return { ranked: [] };
  const roots = folderRoots(data.folders);
  const root = roots.get(source.id);
  if (!root) return { ranked: [] };
  const folders = data.folders.filter(
    (folder) => roots.get(folder.id) === root && eligibleDestination(folder),
  );
  if (!folders.length) return { ranked: [] };
  const names = new Map<string, ManagerFolder | null>();
  for (const folder of folders) recordName(names, folder);
  const context = deriveBookmarkContext(suggestionTitle(bookmark.title), bookmark.url);
  const learned = learnedSuggestion(context, names, source.id, rules);
  if (learned === "blocked") return { ranked: [] };
  if (learned) return { ranked: [learned], choice: learned };

  const page = pageContext(bookmark);
  if (!page) return { ranked: [] };
  const topic = resolveTopic(context, page.terms);
  const destinations = new Map(folders.map((folder) => [folder.id, folder]));
  let voted = history(bookmark, data.bookmarks, destinations, context, topic);
  if (voted === "ambiguous") return { ranked: [] };

  const index = buildLibraryIndex(
    folders,
    data.bookmarks,
    bookmark.id,
    page.key,
    new Set(page.terms),
  );
  const ranked = [...index.profiles.values()]
    .map((profile) => scoreProfile(index, profile, page, topic, context))
    .filter((row): row is RankedFolder => row !== null)
    .sort((a, b) => b.score - a.score || (a.destination.id < b.destination.id ? -1 : 1));
  let unique = ranked.filter(
    (row) => names.get(normalizeFolderName(row.destination.name)) === row.destination,
  );
  if (topic) {
    const holdsScript = (row: RankedFolder) => {
      const pages = index.profiles.get(row.destination.id)?.pages ?? [];
      return (
        sameScript(row.destination.name, bookmark.title) ||
        pages.some((member) => sameScript(member.title, bookmark.title))
      );
    };
    if (unique.some(holdsScript)) {
      unique = unique.filter(
        (row) =>
          holdsScript(row) ||
          !(
            folderFitsEveryday(row.destination.name, topic) ||
            anchorFolder(row.destination.name) === topic ||
            contentsSupportTopic(
              index.profiles.get(row.destination.id)?.pages.map((member) => member.terms) ?? [],
              topic,
            )
          ),
      );
    }
  }

  if (voted && topic) {
    const vote = voted;
    const votedPages = index.profiles.get(vote.destination.id)?.pages ?? [];
    const votedHoldsScript = votedPages.some((member) => sameScript(member.title, bookmark.title));
    if (!votedHoldsScript) {
      const rivals = unique.filter((row) => {
        if (row.destination.id === vote.destination.id) return false;
        const pages = index.profiles.get(row.destination.id)?.pages ?? [];
        const holdsScript =
          sameScript(row.destination.name, bookmark.title) ||
          pages.some((member) => sameScript(member.title, bookmark.title));
        return (
          holdsScript &&
          (folderFitsEveryday(row.destination.name, topic) ||
            anchorFolder(row.destination.name) === topic ||
            contentsSupportTopic(
              pages.map((member) => member.terms),
              topic,
            ))
        );
      });
      if (rivals.length === 1) {
        voted = { ...voted, destination: rivals[0]!.destination, evidence: topic };
      }
    }
  }
  if (voted) {
    const keywordWinner = scoredRanking(unique).choice;
    if (
      voted.reason === "topic" &&
      keywordWinner?.reason === "keywords" &&
      keywordWinner.destination.id !== voted.destination.id &&
      topic &&
      folderFitsEveryday(voted.destination.name, topic) &&
      folderFitsEveryday(keywordWinner.destination.name, topic)
    ) {
      return { ranked: unique, choice: keywordWinner };
    }
    const rest = unique.filter((row) => row.destination.id !== voted.destination.id);
    return { ranked: [voted, ...rest], choice: voted };
  }
  // A single soft name match can have no lexical score at all. Recheck
  // it against all folder names with the same policy as an empty library.
  const [only] = unique;
  if (!only || (unique.length === 1 && only.reason === "name" && only.score < MIN_SCORE)) {
    const named = byName(folders, context, topic);
    return named && named.destination.id !== source.id
      ? { ranked: [named], choice: named }
      : { ranked: [] };
  }
  return scoredRanking(unique);
}

export function rankFolders(
  bookmark: ManagerBookmark,
  data: ManagerData,
  rules: readonly FilingRule[],
): RankedFolder[] {
  return rank(bookmark, data, rules).ranked;
}

export function suggestFolder(
  bookmark: ManagerBookmark,
  data: ManagerData,
  rules: readonly FilingRule[],
): Omit<FolderSuggestion, "score"> | null {
  const { choice } = rank(bookmark, data, rules);
  return choice && choice.destination.id !== bookmark.parentId ? suggestionView(choice) : null;
}

export function suggestionView(row: FolderSuggestion): Omit<FolderSuggestion, "score"> {
  return {
    destination: row.destination,
    reason: row.reason,
    evidence: row.evidence,
    count: row.count,
  };
}
