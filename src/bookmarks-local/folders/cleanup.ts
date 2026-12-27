import { suggestCollections, type Collection, type CollectionTitle } from "./cleanup-groups";
import { cleanupProfiles, type CleanupLibrary } from "./cleanup-signals";
import { suggestMerges } from "./cleanup-merges";
import { suggestSingles } from "./cleanup-singles";

// Cleanup has no edit representation. A review cannot become an implicit
// folder deletion, move or rename in the editor's Apply selected operation.
export type CleanupSuggestion =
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
  const profiles = await cleanupProfiles(data, learnedNames, checkpoint);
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
  // Prefer one consolidation over a second, contradictory filing suggestion.
  const sources = leaves.filter((p) => p.folder.count === 1 && !reserved.has(p.folder.id));
  const destinations = profiles.filter((p) => !reserved.has(p.folder.id));
  await checkpoint?.();
  for (const { source, target, reason } of suggestSingles(sources, destinations)) {
    reserved.add(source.folder.id);
    reserved.add(target.folder.id);
    rows.push({ kind: "single", source: source.folder.id, target: target.folder.id, reason });
  }
  rows.push(
    ...suggestCollections(
      leaves.filter((p) => !reserved.has(p.folder.id)),
      data.folders,
      title,
    ),
  );
  for (const { folder } of leaves) {
    if (!folder.count) rows.push({ kind: "empty", source: folder.id, reason: "vacant" });
  }
  return rows;
}
