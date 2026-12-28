import {
  classifyHeuristic,
  deriveBookmarkContext,
  filingMemoryDecision,
  matchFilingMemory,
  normalizeFolderName,
  type FilingRule,
} from "@/shared";
import { reason as suggestionReason } from "../../bookmarks-local/suggestions/presentation";
import { suggestFolder } from "../../bookmarks-local/suggestions/rank";
import { findDuplicateBookmarks } from "./dupes";
import type { ManagerData, ManagerFolder } from "./manager";
import { searchBookmarks, type ManagerBookmark } from "./search";

export const BOOKMARK_ASSISTANT_LIMITS = { scan: 50_000, folders: 10_000, results: 20 } as const;

export type BookmarkAssistantSkill = "find" | "duplicates" | "filing";

export interface BookmarkAssistantRequest {
  skill: BookmarkAssistantSkill;
  scopeFolderId: string | null;

  goal: string;
}

export interface FilingRecommendation {
  bookmark: ManagerBookmark;
  destination: ManagerFolder;
  basis: "learned" | "heuristic";
  rationale: string;
}

export type BookmarkAssistantReport = {
  examined: number;
  total: number;
  partial: boolean;
} & (
  | { skill: "find"; matches: ManagerBookmark[]; matchCount: number }
  | {
      skill: "duplicates";
      groups: { key: string; members: ManagerBookmark[] }[];
      matchCount: number;
    }
  | { skill: "filing"; recommendations: FilingRecommendation[]; matchCount: number }
);

export function bookmarksInScope(
  data: ManagerData,
  scopeFolderId: string | null,
): ManagerBookmark[] {
  if (scopeFolderId === null) return data.bookmarks;
  const parents = new Map(data.folders.map((folder) => [folder.id, folder.parentId]));
  return data.bookmarks.filter((bookmark) => {
    let id: string | undefined = bookmark.parentId;
    const seen = new Set<string>();
    while (id && !seen.has(id)) {
      if (id === scopeFolderId) return true;
      seen.add(id);
      id = parents.get(id);
    }
    return false;
  });
}

/** Filing can compare many folder names. Yield between small local batches so
 * the manager stays usable and a newer tree or request cancels stale analysis. */
export async function runBookmarkAssistantCooperatively(
  data: ManagerData,
  request: BookmarkAssistantRequest,
  rules: readonly FilingRule[],
  checkpoint: () => Promise<boolean>,
): Promise<BookmarkAssistantReport | null> {
  if (request.skill !== "filing") return runBookmarkAssistant(data, request, rules);
  const scope = bookmarksInScope(data, request.scopeFolderId);
  const scanned = scope.slice(0, BOOKMARK_ASSISTANT_LIMITS.scan);
  const focused = searchBookmarks(scanned, request.goal.trim().slice(0, 200)).map((hit) => hit.bm);
  const recommendations: FilingRecommendation[] = [];
  let matchCount = 0;
  let partial = scope.length > scanned.length;
  for (let offset = 0; offset < focused.length; offset += 5) {
    if (!(await checkpoint())) return null;
    const result = runBookmarkAssistant(
      { ...data, bookmarks: focused.slice(offset, offset + 5) },
      { ...request, scopeFolderId: null, goal: "" },
      rules,
    );
    if (result.skill !== "filing") continue;
    matchCount += result.matchCount;
    partial ||= result.partial;
    recommendations.push(
      ...result.recommendations.slice(
        0,
        BOOKMARK_ASSISTANT_LIMITS.results - recommendations.length,
      ),
    );
  }
  return {
    skill: "filing",
    examined: scanned.length,
    total: scope.length,
    partial,
    recommendations,
    matchCount,
  };
}

export function runBookmarkAssistant(
  data: ManagerData,
  request: BookmarkAssistantRequest,
  rules: readonly FilingRule[] = [],
): BookmarkAssistantReport {
  const folders = new Map(data.folders.map((folder) => [folder.id, folder]));
  const chain = (id: string): ManagerFolder[] => {
    const result: ManagerFolder[] = [];
    const seen = new Set<string>();
    let folder = folders.get(id);
    while (folder && !seen.has(folder.id)) {
      seen.add(folder.id);
      result.push(folder);
      folder = folders.get(folder.parentId);
    }
    return result;
  };
  const root = (id: string): string => {
    const ancestry = chain(id);
    return ancestry.at(-1)?.id ?? id;
  };
  const writable = (id: string): boolean =>
    !chain(id).some((folder) => folder.unmodifiable === "managed");
  const scope = bookmarksInScope(data, request.scopeFolderId);
  // Ordinary search already serves the whole native library in the manager.
  // Only diagnostic passes are capped, never the Find skill's recall.
  const scanned = request.skill === "find" ? scope : scope.slice(0, BOOKMARK_ASSISTANT_LIMITS.scan);
  const focused = searchBookmarks(scanned, request.goal.trim().slice(0, 200)).map((hit) => hit.bm);
  const base = {
    examined: scanned.length,
    total: scope.length,
    partial: scanned.length < scope.length,
  };
  if (request.skill === "find") {
    return {
      ...base,
      skill: "find",
      matches: focused.slice(0, BOOKMARK_ASSISTANT_LIMITS.results),
      matchCount: focused.length,
    };
  }
  if (request.skill === "duplicates") {
    // Filter whole duplicate groups, not their members: a keyword matching one
    // saved title must not hide another copy with a different title.
    const focusedIds = new Set(focused.map((bookmark) => bookmark.id));
    const report = findDuplicateBookmarks(scanned);
    const groups = report.groups.filter((group) =>
      group.members.some((bookmark) => focusedIds.has(bookmark.id)),
    );
    return {
      ...base,
      partial: base.partial || report.groupsTruncated,
      skill: "duplicates",
      groups: groups.slice(0, BOOKMARK_ASSISTANT_LIMITS.results),
      matchCount: groups.length,
    };
  }
  const recommendations: FilingRecommendation[] = [];
  const candidates = data.folders.filter((folder) => !folder.untitled && writable(folder.id));
  const destinations = new Map<
    string,
    { bounded: ManagerFolder[]; byName: Map<string, ManagerFolder[]> }
  >();
  for (const folder of candidates) {
    const rootId = root(folder.id);
    const group = destinations.get(rootId) ?? {
      bounded: [],
      byName: new Map<string, ManagerFolder[]>(),
    };
    if (group.bounded.length < BOOKMARK_ASSISTANT_LIMITS.folders) group.bounded.push(folder);
    const name = normalizeFolderName(folder.name);
    group.byName.set(name, [...(group.byName.get(name) ?? []), folder]);
    destinations.set(rootId, group);
  }
  for (const bookmark of focused) {
    if (!writable(bookmark.parentId)) continue;
    const available = destinations.get(root(bookmark.parentId));
    if (!available) continue;
    const bounded = available.bounded;
    const shared = suggestFolder(bookmark, data, rules);
    if (shared && shared.destination.id !== bookmark.parentId) {
      recommendations.push({
        bookmark,
        destination: shared.destination,
        basis: shared.reason === "learned" ? "learned" : "heuristic",
        rationale: suggestionReason(shared),
      });
      continue;
    }
    const context = deriveBookmarkContext(bookmark.title, bookmark.url);
    const memory = matchFilingMemory(context, rules);
    const decision = memory
      ? filingMemoryDecision(memory, bounded)
      : classifyHeuristic(context, bounded);
    if (decision.action !== "use_existing") continue;
    // Count against ALL native folders, including those beyond the work cap:
    // a truncated candidate list cannot turn an ambiguous name into an ID.
    const matching = available.byName.get(normalizeFolderName(decision.folderName)) ?? [];
    if (matching.length !== 1) continue;
    const destination = matching[0]!;
    if (destination.id === bookmark.parentId) continue;
    recommendations.push({
      bookmark,
      destination,
      basis: memory ? "learned" : "heuristic",
      rationale: decision.rationale,
    });
  }
  return {
    ...base,
    partial: base.partial || candidates.length > BOOKMARK_ASSISTANT_LIMITS.folders,
    skill: "filing",
    recommendations: recommendations.slice(0, BOOKMARK_ASSISTANT_LIMITS.results),
    matchCount: recommendations.length,
  };
}
