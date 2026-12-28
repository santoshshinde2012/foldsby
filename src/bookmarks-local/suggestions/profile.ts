import type { ManagerFolder } from "../../lib/bookmarks/manager";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { tokenize } from "../../shared/bookmarks";
import { pageContext, routeKey, pathPrefix, type PageContext } from "./context";
import { keywordPhrases, supportedKeywords } from "./keyword-evidence";
import { eligibleDestination } from "./eligibility";

export interface FolderProfile {
  folder: ManagerFolder;
  pages: PageContext[];
  hosts: Map<string, number>;
  prefixes: Map<string, number>;
  tf: Map<string, number>;
  length: number;
  nameTerms: string[];
  keywordTerms: string[];
  newest: number;
}

export interface LibraryIndex {
  profiles: Map<string, FolderProfile>;
  df: Map<string, number>;
  folders: number;
  averageLength: number;
  hostFolders: Map<string, Set<string>>;
}

function addCount(map: Map<string, number>, key: string, amount = 1): void {
  if (!key) return;
  map.set(key, (map.get(key) ?? 0) + amount);
}

/** Build one inverted folder index for a library snapshot. */
export function buildLibraryIndex(
  folders: readonly ManagerFolder[],
  bookmarks: readonly ManagerBookmark[],
  excludeId?: string,
  excludeKey?: string,
  evidence?: ReadonlySet<string>,
): LibraryIndex {
  const destinations = new Map(
    folders.filter((folder) => eligibleDestination(folder)).map((folder) => [folder.id, folder]),
  );
  const keywords = new Map<string, string>();
  const pages = new Map<string, PageContext | null>();
  const owners = new Map<string, string>();
  for (const bookmark of bookmarks) {
    const folder = destinations.get(bookmark.parentId);
    if (!folder) continue;
    if (bookmark.folderContext && !keywords.has(folder.id))
      keywords.set(folder.id, bookmark.folderContext);
    if (bookmark.id === excludeId) continue;
    const page = pageContext(bookmark);
    if (!page || page.key === excludeKey) continue;
    const previous = pages.get(page.key);
    if (previous === null) continue;
    if (previous && owners.get(page.key) !== folder.id) {
      pages.set(page.key, null);
      continue;
    }
    pages.set(page.key, page);
    owners.set(page.key, folder.id);
  }

  const profiles = new Map<string, FolderProfile>();
  for (const folder of destinations.values()) {
    profiles.set(folder.id, {
      folder,
      pages: [],
      hosts: new Map(),
      prefixes: new Map(),
      tf: new Map(),
      length: 0,
      nameTerms: tokenize(folder.name),
      keywordTerms: [...supportedKeywords(keywordPhrases(keywords.get(folder.id) ?? ""), evidence)],
      newest: 0,
    });
  }

  const hostFolders = new Map<string, Set<string>>();
  for (const page of pages.values()) {
    if (!page) continue;
    const folderId = owners.get(page.key);
    const profile = folderId ? profiles.get(folderId) : undefined;
    if (!profile) continue;
    profile.pages.push(page);
    profile.newest = Math.max(profile.newest, page.dateAdded);
    addCount(profile.hosts, page.host);
    const prefix = pathPrefix(page.path);
    if (prefix) addCount(profile.prefixes, routeKey(page.host, prefix));
    for (const term of page.terms) addCount(profile.tf, term);
    const hosts = hostFolders.get(page.host) ?? new Set<string>();
    hosts.add(profile.folder.id);
    hostFolders.set(page.host, hosts);
  }

  const df = new Map<string, number>();
  let lengthSum = 0;
  for (const profile of profiles.values()) {
    for (const term of profile.nameTerms) addCount(profile.tf, term, 2);
    for (const term of profile.keywordTerms) addCount(profile.tf, term, 2);
    profile.length = [...profile.tf.values()].reduce((sum, count) => sum + count, 0);
    lengthSum += profile.length;
    for (const term of profile.tf.keys()) addCount(df, term);
  }

  return {
    profiles,
    df,
    folders: profiles.size,
    averageLength: profiles.size ? lengthSum / profiles.size : 0,
    hostFolders,
  };
}

const K1 = 1.2;
const B = 0.75;

export function bm25(
  index: LibraryIndex,
  profile: FolderProfile,
  terms: readonly string[],
): number {
  if (!terms.length || !profile.length || !index.averageLength) return 0;
  let score = 0;
  for (const term of terms) {
    const tf = profile.tf.get(term) ?? 0;
    if (!tf) continue;
    const df = index.df.get(term) ?? 0;
    const idf = Math.log(1 + (index.folders - df + 0.5) / (df + 0.5));
    const denom = tf + K1 * (1 - B + B * (profile.length / index.averageLength));
    score += idf * ((tf * (K1 + 1)) / denom);
  }
  return score;
}
