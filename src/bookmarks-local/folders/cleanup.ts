import { suggestCollections, type Collection, type CollectionTitle } from "./cleanup-groups";
import { cleanupProfiles, type CleanupLibrary } from "./cleanup-signals";
import { contextualSingles, canReviewSingle, type ContextMove } from "./single-context";
import { groupSubjects, type SubjectGroup } from "./single-groups";
import { suggestMerges } from "./cleanup-merges";
import { suggestSingles } from "./cleanup-singles";

// Cleanup has no edit representation. A review cannot become an implicit
// folder deletion, move or rename in the editor's Apply selected operation.
export type CleanupSuggestion =
  | ContextMove
  | SubjectGroup
  | Collection
  | { kind: "merge"; source: string; target: string; reason: "names" | "pages" | "overlap" }
  | { kind: "single"; source: string; target: string; reason: "site" | "topic" | "parent" }
  | { kind: "empty"; source: string; reason: "vacant" };

export async function analyzeCleanup(
  data: CleanupLibrary,
  title: CollectionTitle,
  learnedNames: readonly string[] = [],
  checkpoint?: () => Promise<void>,
): Promise<CleanupSuggestion[]> {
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
  for (const { folder } of leaves) {
    if (!folder.count && !reserved.has(folder.id))
      rows.push({ kind: "empty", source: folder.id, reason: "vacant" });
  }
  return rows;
}
