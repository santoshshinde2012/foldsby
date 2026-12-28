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
import { pageContext, pathPrefix } from "./context";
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

function resolveTopic(context: BookmarkContext, terms: readonly string[]): string | undefined {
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
  const words = topic
    ? topicTerms(topic)
    : new Set(
        tokenize(suggestionTitle(bookmark.title)).filter(
          (word) =>
            !GENERIC.has(word) &&
            !isRankStop(word) &&
            !isAmbiguousTerm(word) &&
            /\p{L}/u.test(word) &&
            (word.length >= 4 ||
              /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word)),
        ),
      );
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
          reason: evidence === context.host ? "site" : "topic",
          evidence,
          count,
          score: count,
        };
      }
    }
  }
  return ambiguous ? "ambiguous" : best;
}

function byName(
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
    if (first.score === ranked[1]?.score) return null;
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
  const pathCount = prefix ? (profile.prefixes.get(prefix) ?? 0) : 0;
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
  const contentHits = overlap(distinctiveTerms, [...profile.tf.keys()]);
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
  if (
    hostOwners > 1 &&
    hostCount > 0 &&
    hostCount * 2 <= [...(index.hostFolders.get(page.host) ?? [])].length
  )
    return null;

  let reason: SuggestionReason = "content";
  let evidence = contentHits[0] ?? nameHits[0] ?? profile.folder.name;
  let count = profile.pages.length;
  if (hostCount >= 2 || (hostCount === 1 && hostOwners === 1 && profile.pages.length >= 2)) {
    reason = "site";
    evidence = page.host;
    count = hostCount;
  } else if (pathCount >= 2) {
    reason = "path";
    evidence = prefix;
    count = pathCount;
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
  } else if (
    contentHits.length === 0 &&
    keywordHits.length === 0 &&
    !(hostCount === 1 && hostOwners === 1 && profile.pages.length >= 2) &&
    hostCount < 2 &&
    pathCount < 2 &&
    !topicHit
  ) {
    return null;
  } else if (
    contentHits.length < 2 &&
    keywordHits.length === 0 &&
    hostCount < 2 &&
    pathCount < 2 &&
    !topicHit
  ) {
    return null;
  }

  return { destination: profile.folder, reason, evidence, count, score };
}

function eligibleFolders(bookmark: ManagerBookmark, data: ManagerData): ManagerFolder[] | null {
  const source = data.folders.find((folder) => folder.id === bookmark.parentId);
  if (
    !source ||
    source.unmodifiable ||
    source.folderType === "managed" ||
    !eligibleSaveUrl(bookmark.url)
  )
    return null;
  return data.folders.filter(
    (folder) => folder.syncing === source.syncing && eligibleDestination(folder),
  );
}

function learnedSuggestion(
  bookmark: ManagerBookmark,
  folders: ManagerFolder[],
  source: ManagerFolder,
  rules: readonly FilingRule[],
): FolderSuggestion | null | "blocked" {
  const context = deriveBookmarkContext(suggestionTitle(bookmark.title), bookmark.url);
  const learned = matchFilingMemory(context, rules);
  if (!learned) return null;
  const name = normalizeFolderName(learned.rule.folderName);
  const matching = folders.filter((folder) => normalizeFolderName(folder.name) === name);
  const destination = matching[0];
  if (matching.length !== 1 || !destination) return "blocked";
  if (destination.id === source.id) return "blocked";
  return {
    destination,
    reason: "learned",
    evidence: learned.rule.scope === "token" ? learned.rule.key : context.host,
    count: learned.rule.hits,
    score: learned.confidence,
  };
}

export function rankFolders(
  bookmark: ManagerBookmark,
  data: ManagerData,
  rules: readonly FilingRule[],
): RankedFolder[] {
  const folders = eligibleFolders(bookmark, data);
  const source = data.folders.find((folder) => folder.id === bookmark.parentId);
  if (!folders || !source) return [];
  const learned = learnedSuggestion(bookmark, folders, source, rules);
  if (learned === "blocked") return [];
  if (learned) return [learned];

  const context = deriveBookmarkContext(suggestionTitle(bookmark.title), bookmark.url);
  const pageTerms = pageContext(bookmark)?.terms ?? context.tokens;
  const topic = resolveTopic(context, pageTerms);
  const destinations = new Map(folders.map((folder) => [folder.id, folder]));
  let voted = history(bookmark, data.bookmarks, destinations, context, topic);
  if (voted === "ambiguous") return [];

  const page = pageContext(bookmark);
  if (!page) return [];
  const index = buildLibraryIndex(
    folders,
    data.bookmarks,
    bookmark.id,
    canonicalBookmarkUrl(bookmark.url),
  );
  const ranked = [...index.profiles.values()]
    .filter((profile) => profile.folder.syncing === source.syncing)
    .map((profile) => scoreProfile(index, profile, page, topic, context))
    .filter((row): row is RankedFolder => row !== null)
    .sort((a, b) => b.score - a.score || (a.destination.id < b.destination.id ? -1 : 1));
  const names = new Map<string, number>();
  for (const folder of folders) {
    const key = normalizeFolderName(folder.name);
    names.set(key, (names.get(key) ?? 0) + 1);
  }
  let unique = ranked.filter(
    (row) => (names.get(normalizeFolderName(row.destination.name)) ?? 0) === 1,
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
    const keywordWinner = unique.find(
      (row) => row.reason === "keywords" && row.destination.id !== voted.destination.id,
    );
    if (
      voted.reason === "topic" &&
      keywordWinner &&
      topic &&
      folderFitsEveryday(voted.destination.name, topic) &&
      folderFitsEveryday(keywordWinner.destination.name, topic)
    ) {
      const rest = unique.filter((row) => row.destination.id !== keywordWinner.destination.id);
      return [keywordWinner, ...rest];
    }
    const rest = unique.filter((row) => row.destination.id !== voted.destination.id);
    return [voted, ...rest];
  }
  if (!unique.length) {
    const named = byName(folders, context, topic);
    return named && named.destination.id !== source.id ? [named] : [];
  }
  return unique;
}

export function suggestFolder(
  bookmark: ManagerBookmark,
  data: ManagerData,
  rules: readonly FilingRule[],
): Omit<FolderSuggestion, "score"> | null {
  const source = data.folders.find((folder) => folder.id === bookmark.parentId);
  if (!source) return null;
  const ranked = rankFolders(bookmark, data, rules);
  const best = ranked[0];
  if (!best || best.destination.id === source.id) return null;
  if (
    best.reason === "learned" ||
    best.reason === "site" ||
    best.reason === "topic" ||
    best.reason === "keywords" ||
    best.reason === "path"
  ) {
    return suggestionView(best);
  }
  if (best.reason === "name" && best.score <= 1) return suggestionView(best);
  const second = ranked[1];
  if (best.score < MIN_SCORE) return null;
  if (second && best.score - second.score < MIN_MARGIN) return null;
  return suggestionView(best);
}

export function suggestionView(row: FolderSuggestion): Omit<FolderSuggestion, "score"> {
  return {
    destination: row.destination,
    reason: row.reason,
    evidence: row.evidence,
    count: row.count,
  };
}
