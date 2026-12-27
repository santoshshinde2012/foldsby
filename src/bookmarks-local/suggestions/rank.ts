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
  TOPIC_LEXICON,
  type BookmarkContext,
  type FilingRule,
} from "../../shared/bookmarks";
import { eligibleDestination, eligibleSaveUrl, suggestionTitle } from "./eligibility";

export interface FolderSuggestion {
  destination: ManagerFolder;
  reason: "learned" | "site" | "topic" | "name";
  evidence: string;
  count: number;
}

// Without a recognized topic, look for a repeated subject in the titles.
// A shared page label such as "guide" says little about where a page belongs.
const generic = new Set(
  tokenize(
    "guide tutorial overview reference article documentation docs blog introduction with from this that",
  ),
);

function subjectWords(title: string, topic: string | undefined): Set<string> {
  if (topic) {
    const entry = TOPIC_LEXICON.find((item) => item.topic === topic);
    return new Set(entry ? entry.keywords.flatMap(tokenize) : tokenize(topic));
  }
  return new Set(
    tokenize(title)
      .filter(
        (word) =>
          !generic.has(word) &&
          /\p{L}/u.test(word) &&
          (word.length >= 4 || /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word)),
      )
      .slice(0, 8),
  );
}

interface Page {
  folder: ManagerFolder;
  signals: Set<string>;
}

/** Each canonical page gets at most one vote per signal. A page saved in
 * multiple folders is ambiguous evidence, whichever copy appears first. */
function history(
  bookmark: ManagerBookmark,
  bookmarks: readonly ManagerBookmark[],
  destinations: ReadonlyMap<string, ManagerFolder>,
  context: BookmarkContext,
  topic: string | undefined,
): FolderSuggestion | null | "ambiguous" {
  const words = subjectWords(context.title, topic);
  const seed = canonicalBookmarkUrl(bookmark.url);
  const pages = new Map<string, Page | null>();
  for (const row of bookmarks) {
    const folder = destinations.get(row.parentId);
    if (!folder || row.id === bookmark.id) continue;
    if (!eligibleSaveUrl(row.url)) continue;
    const host = row.host;
    const key = canonicalBookmarkUrl(row.url);
    if (key === seed) continue;
    const previous = pages.get(key);
    if (previous === null) continue;
    if (previous && previous.folder !== folder) {
      pages.set(key, null);
      continue;
    }
    const signals = previous?.signals ?? new Set<string>();
    if (host === context.host) signals.add(host);
    // Host labels can name known topics. Arbitrary shared suffixes such as
    // ".dev" must never supply a match between unrelated sites.
    const title = suggestionTitle(row.title);
    const extra = `${row.pageMeta ?? ""} ${(row.tags ?? []).join(" ")}`;
    for (const word of tokenize(topic ? `${title} ${host} ${extra}` : `${title} ${extra}`)) {
      if (words.has(word)) signals.add(topic ?? word);
    }
    pages.set(key, { folder, signals });
  }

  const votes = new Map<string, Map<ManagerFolder, number>>();
  // For equal evidence about the same folder prefer the site, then the
  // bookmark's own word order. Tree order must never decide the result.
  for (const signal of [context.host, ...(topic ? [topic] : words)]) {
    votes.set(signal, new Map());
  }
  for (const page of pages.values()) {
    if (!page) continue;
    for (const signal of page.signals) {
      const counts = votes.get(signal)!;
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
        };
      }
    }
  }
  return ambiguous ? "ambiguous" : best;
}

function byName(
  folders: ManagerFolder[],
  context: BookmarkContext,
  topic: string | undefined,
): FolderSuggestion | null {
  // The batch classifier breaks equal scores by usage and tree order.
  // A single-save proposal needs a unique winner instead.
  const ranked = folders
    .filter((folder) => fitsFolderName(context, folder.name))
    .map((folder) => ({ folder, score: folderCoverage(context, folder.name) }))
    .sort((a, b) => b.score - a.score);
  const first = ranked[0];
  if (first) {
    if (first.score === ranked[1]?.score) return null;
    return { destination: first.folder, reason: "name", evidence: first.folder.name, count: 0 };
  }
  if (!topic) return null;
  for (const node of nodeChain(topic)) {
    const matches = folders.filter((folder) => anchorFolder(folder.name) === node);
    if (matches.length > 1) return null;
    if (matches[0]) return { destination: matches[0], reason: "name", evidence: topic, count: 0 };
  }
  return null;
}

export function suggestFolder(
  bookmark: ManagerBookmark,
  data: ManagerData,
  rules: readonly FilingRule[],
): FolderSuggestion | null {
  const source = data.folders.find((folder) => folder.id === bookmark.parentId);
  if (
    !source ||
    source.unmodifiable ||
    source.folderType === "managed" ||
    !eligibleSaveUrl(bookmark.url)
  )
    return null;
  // ManagerData propagates managed ancestry. Keep the current folder in the
  // competition so a second-place alternative never displaces a correct save.
  const folders = data.folders.filter(
    (folder) => folder.syncing === source.syncing && eligibleDestination(folder),
  );
  const context = deriveBookmarkContext(suggestionTitle(bookmark.title), bookmark.url);
  const learned = matchFilingMemory(context, rules);
  if (learned) {
    const { rule } = learned;
    const name = normalizeFolderName(rule.folderName);
    const matching = folders.filter((folder) => normalizeFolderName(folder.name) === name);
    const destination = matching[0];
    if (matching.length !== 1 || !destination || destination === source) return null;
    return {
      destination,
      reason: "learned",
      evidence: rule.scope === "token" ? rule.key : context.host,
      count: rule.hits,
    };
  }
  const topic = deriveTopicFolder(context)?.name;
  const destinations = new Map(folders.map((folder) => [folder.id, folder]));
  const suggestion =
    history(bookmark, data.bookmarks, destinations, context, topic) ??
    byName(folders, context, topic);
  if (!suggestion || suggestion === "ambiguous" || suggestion.destination === source) return null;
  return suggestion;
}
