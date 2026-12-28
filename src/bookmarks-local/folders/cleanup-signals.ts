import { canonicalBookmarkUrl } from "../../lib/bookmarks/dupes";
import type { ManagerData, ManagerFolder } from "../../lib/bookmarks/manager";
import { normalizeFolderName, tokenize } from "../../shared/bookmarks";
import { eligibleDestination, eligibleSaveUrl } from "../suggestions/eligibility";
import { singleSignals, type SingleSignals } from "./single-signals";
import { pathOf, pathPrefix, routeKey } from "../suggestions/context";
import { pageWords, usefulWord } from "./single-topics";
import { pageSignals } from "./patterns";

export type CleanupLibrary = ManagerData & { contexts: ReadonlyMap<string, string> };
export interface CleanupProfile {
  folder: ManagerFolder;
  urls: ReadonlySet<string>;
  hosts: ReadonlyMap<string, number>;
  topics: ReadonlyMap<string, number>;
  categories: ReadonlyMap<string, number>;
  page?: SingleSignals | undefined;
  evidence?: ReadonlyMap<string, number>;
  routes?: ReadonlyMap<string, number>;
  terms: ReadonlyMap<string, number>;
}

// A temporarily empty queue can be the intended destination of future saves.
const queue =
  /^(?:inbox|read(ing)? ?(later|list|queue)|to (do|read|watch|review)|todo|watch ?later|queue|favorites|favourites|reading|wishlist|wish list|à lire|lire plus tard|leseliste|später lesen|leer más tarde|lista de lectura|ler mais tarde|leggi dopo|later lezen|прочитать позже|リーディングリスト|稍后阅读|稍後閱讀|나중에 읽기|बाद में पढ़ें|القراءة لاحقًا|przeczytaj później)$/u;

function profile(folder: ManagerFolder) {
  return {
    folder,
    urls: new Set<string>(),
    hosts: new Map<string, number>(),
    topics: new Map<string, number>(),
    categories: new Map<string, number>(),
    terms: new Map<string, number>(),
    page: undefined as SingleSignals | undefined,
    evidence: new Map<string, number>(),
    routes: new Map<string, number>(),
    seen: 0,
  };
}

function record(map: Map<string, number>, key: string | undefined) {
  if (key) map.set(key, (map.get(key) ?? 0) + 1);
}

// A single ineligible bookmark disqualifies its folder. Simply skipping the
// page can turn a private or mixed folder into a confident public match.
export async function cleanupProfiles(
  data: CleanupLibrary,
  learnedNames: readonly string[],
  checkpoint?: () => Promise<void>,
  { includeDestinations = false } = {},
): Promise<CleanupProfile[]> {
  const protectedNames = new Set(learnedNames.map(normalizeFolderName));
  const candidates = new Map<string, ReturnType<typeof profile>>();
  for (const [i, f] of data.folders.entries()) {
    if (checkpoint && i % 256 === 0) await checkpoint();
    if (
      !eligibleDestination(f) ||
      (!includeDestinations && data.contexts.has(f.id)) ||
      protectedNames.has(normalizeFolderName(f.name)) ||
      queue.test(
        f.name
          .normalize("NFKC")
          .trim()
          .toLowerCase()
          .replace(/[\s_-]+/gu, " "),
      )
    )
      continue;
    candidates.set(f.id, profile(f));
  }
  for (const [i, bm] of data.bookmarks.entries()) {
    if (checkpoint && i % 128 === 0) await checkpoint();
    const p = candidates.get(bm.parentId);
    if (!p) continue;
    if (bm.unmodifiable || !eligibleSaveUrl(bm.url)) {
      candidates.delete(bm.parentId);
      continue;
    }
    p.seen++;
    const key = canonicalBookmarkUrl(bm.url);
    if (p.urls.has(key)) continue;
    p.urls.add(key);
    const page = singleSignals(bm);
    if (page) {
      if (p.folder.count === 1) p.page = page;
      for (const token of pageWords(page)) record(p.evidence, token);
      // Index only routes backed by two words the safe path extractor kept.
      // Repeated words already participate in the sibling index.
      if (page.path.size >= 2) {
        const prefix = pathPrefix(pathOf(bm.url));
        const terms = new Set(tokenize(prefix));
        if (terms.size >= 2 && [...terms].every((term) => page.path.has(term) && usefulWord(term)))
          record(p.routes, routeKey(page.domain, prefix));
      }
    }
    const { host, topic, category, words } = pageSignals(bm);
    record(p.hosts, host);
    record(p.topics, topic);
    record(p.categories, category);
    for (const word of words.keys()) record(p.terms, word);
  }
  return [...candidates.values()].filter((p) => p.seen === p.folder.count);
}
