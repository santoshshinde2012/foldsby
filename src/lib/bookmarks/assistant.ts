import type { FilingRule } from "@/shared";
import { filingMatches } from "../../bookmarks-local/suggestions/filing";
import { reason as suggestionReason } from "../../bookmarks-local/suggestions/presentation";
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
  const steps = report(data, request, rules);
  while (await checkpoint()) {
    const step = steps.next();
    if (step.done) return step.value;
  }
  return null;
}

export function runBookmarkAssistant(
  data: ManagerData,
  request: BookmarkAssistantRequest,
  rules: readonly FilingRule[] = [],
): BookmarkAssistantReport {
  const steps = report(data, request, rules);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

function* report(
  data: ManagerData,
  request: BookmarkAssistantRequest,
  rules: readonly FilingRule[],
): Generator<void, BookmarkAssistantReport> {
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
  let matchCount = 0;
  // A partial history can turn split votes into false majorities. Above the
  // evidence cap, keep learned rules and folder names only.
  const overflow =
    data.bookmarks.length > BOOKMARK_ASSISTANT_LIMITS.scan ||
    data.folders.length > BOOKMARK_ASSISTANT_LIMITS.folders;
  if (focused.length) {
    yield* filingMatches(
      overflow ? { ...data, bookmarks: [] } : data,
      focused,
      rules,
      (bookmark, choice) => {
        matchCount++;
        if (recommendations.length < BOOKMARK_ASSISTANT_LIMITS.results)
          recommendations.push({
            bookmark,
            destination: choice.destination,
            basis: choice.reason === "learned" ? "learned" : "heuristic",
            rationale: suggestionReason(choice),
          });
      },
    );
  }
  return {
    ...base,
    partial: base.partial || overflow,
    skill: "filing",
    recommendations,
    matchCount,
  };
}
