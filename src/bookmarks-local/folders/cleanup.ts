import { reviewTopics, type TopicReview } from "./semantic-review";
import { suggestCollections, type Collection, type CollectionTitle } from "./cleanup-groups";
import { cleanupProfiles, type CleanupLibrary } from "./cleanup-signals";
import { contextualSingles, canReviewSingle, type ContextMove } from "./single-context";
import { groupSubjects, type SubjectGroup } from "./single-groups";
import { suggestMerges } from "./cleanup-merges";
import { suggestSingles } from "./cleanup-singles";
import { suggestFolder } from "../suggestions/rank";

// Cleanup suggestions stay separate from the folder editor. Applying them is
// an explicit, confirmed action in CleanupReview.
export type CleanupSuggestion =
  | ContextMove
  | SubjectGroup
  | Collection
  | { kind: "merge"; source: string; target: string; reason: "names" | "pages" | "overlap" }
  | { kind: "single"; source: string; target: string; reason: "site" | "topic" | "parent" }
  | { kind: "empty"; source: string; reason: "vacant" };

async function planCleanup(
  data: CleanupLibrary,
  title: CollectionTitle,
  learnedNames: readonly string[] = [],
  checkpoint?: () => Promise<void>,
) {
  const parents = new Set(data.folders.map((f) => f.parentId));
  const all = await cleanupProfiles(data, learnedNames, checkpoint, { includeDestinations: true });
  const profiles = all.filter((p) => !data.contexts.has(p.folder.id));
  const leaves = profiles.filter(
    (p) => !parents.has(p.folder.id) && p.folder.totalCount === p.folder.count,
  );
  const rows: CleanupSuggestion[] = [];
  const reserved = new Set<string>();
  await checkpoint?.();
  for (const { source, target, reason } of suggestMerges(
    leaves.filter((p) => p.folder.count > 0),
  )) {
    rows.push({ kind: "merge", source: source.folder.id, target: target.folder.id, reason });
    reserved.add(source.folder.id);
    reserved.add(target.folder.id);
  }
  // A verified product family precedes a weaker shared title word.
  const available = leaves.filter(
    (p) => !reserved.has(p.folder.id) && (p.folder.count !== 1 || canReviewSingle(p)),
  );
  const families = suggestCollections(available, data.folders, title);
  for (const row of families) {
    for (const id of [row.source, ...row.companions]) reserved.add(id);
    rows.push(row);
  }
  const sources = available.filter((p) => p.folder.count === 1 && !reserved.has(p.folder.id));
  const { moves, unplaced, fallback } = await contextualSingles(
    sources,
    all.filter((p) => !reserved.has(p.folder.id)),
    data.contexts,
    checkpoint,
  );
  for (const move of moves) {
    reserved.add(move.source);
    reserved.add(move.target);
    rows.push(move);
  }
  await checkpoint?.();
  const destinations = profiles.filter((p) => !reserved.has(p.folder.id));
  for (const { source, target, reason } of suggestSingles(fallback, destinations)) {
    reserved.add(source.folder.id);
    reserved.add(target.folder.id);
    rows.push({ kind: "single", source: source.folder.id, target: target.folder.id, reason });
  }
  rows.push(
    ...groupSubjects(
      unplaced.filter((p) => !reserved.has(p.profile.folder.id)),
      data.folders,
      families,
    ),
  );
  // After the conservative cleanup passes, leftover singletons can still use
  // the save ranker when the evidence is a path, keyword, or content match.
  // Site votes stay with the cleanup matcher, which already excludes platforms.
  const covered = new Set(
    rows.flatMap((row) => [row.source, ...("companions" in row ? row.companions : [])]),
  );
  for (const source of fallback) {
    if (reserved.has(source.folder.id) || covered.has(source.folder.id) || !source.page) continue;
    const bookmark = data.bookmarks.find((item) => item.parentId === source.folder.id && item.url);
    if (!bookmark) continue;
    const suggestion = suggestFolder(bookmark, data, []);
    if (
      !suggestion ||
      (suggestion.reason !== "path" &&
        suggestion.reason !== "keywords" &&
        suggestion.reason !== "content") ||
      suggestion.destination.id === source.folder.id ||
      reserved.has(suggestion.destination.id)
    )
      continue;
    reserved.add(source.folder.id);
    reserved.add(suggestion.destination.id);
    rows.push({
      kind: "single",
      source: source.folder.id,
      target: suggestion.destination.id,
      reason: "topic",
    });
  }
  for (const { folder } of leaves) {
    if (!folder.count && !reserved.has(folder.id))
      rows.push({ kind: "empty", source: folder.id, reason: "vacant" });
  }
  return { rows, all, leaves };
}

export async function analyzeCleanup(
  ...input: Parameters<typeof planCleanup>
): Promise<CleanupSuggestion[]> {
  return (await planCleanup(...input)).rows;
}

export type ReviewRow = CleanupSuggestion | TopicReview;
export async function reviewCleanup(
  data: CleanupLibrary,
  title: CollectionTitle,
  learnedNames: readonly string[] = [],
  checkpoint?: () => Promise<void>,
): Promise<ReviewRow[]> {
  const { rows, all, leaves } = await planCleanup(data, title, learnedNames, checkpoint);
  const covered = new Set(
    rows.flatMap((row) => [row.source, ...("companions" in row ? row.companions : [])]),
  );
  const eligible = leaves.filter((p) => p.folder.count === 1 && !covered.has(p.folder.id));
  const topics = await reviewTopics(data, all, eligible, checkpoint);
  return [...rows, ...topics];
}
