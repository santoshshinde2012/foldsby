import { singletonPathAllowed } from "./singleton-path";
import { retainedChildren } from "./retain-children";
import { reviewTopics, type TopicReview } from "./semantic-review";
import { suggestCollections, type Collection, type CollectionTitle } from "./cleanup-groups";
import { cleanupProfiles, type CleanupLibrary } from "./cleanup-signals";
import { contextualSingles, canReviewSingle, type ContextMove } from "./single-context";
import { groupSubjects, type SubjectGroup } from "./single-groups";
import { suggestMerges } from "./cleanup-merges";
import { mixedBranches } from "./mixed-branches";
import { suggestSingles } from "./cleanup-singles";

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
  const allowed = singletonPathAllowed(
    new Map(data.folders.map((f) => [f.id, f])),
    data.contexts,
    learnedNames,
  );
  const families = suggestCollections(available, data.folders, title).filter((row) =>
    [row.source, ...row.companions].every((id) => allowed(id, row.name)),
  );
  families.push(...(await mixedBranches(data, available, families, allowed, checkpoint)));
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
  const availableTopics = leaves.filter((p) => p.folder.count === 1 && !reserved.has(p.folder.id));
  const topics = await reviewTopics(data, all, availableTopics, checkpoint);
  const groups = groupSubjects(
    unplaced.filter((p) => !reserved.has(p.profile.folder.id)),
    data.folders,
    families,
    new Map(topics.map((row) => [row.source, row])),
    allowed,
  );
  const grouped = new Set(groups.flatMap((group) => [group.source, ...group.companions]));
  rows.push(...groups);
  await checkpoint?.();
  // A merge keeps a sibling, a group adds a wrapper, and a singleton
  // moving to its parent replaces its folder with a page. Only the empty
  // rows can remove a parent's last child without leaving a replacement.
  const empty = new Set<string>();
  for (const { folder } of leaves) {
    if (!folder.count && !reserved.has(folder.id)) empty.add(folder.id);
  }
  const keep = retainedChildren(data.folders, empty);
  for (const source of empty) {
    if (!keep.has(source)) rows.push({ kind: "empty", source, reason: "vacant" });
  }
  return { rows, topics: topics.filter((row) => !grouped.has(row.source)) };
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
  const { rows, topics } = await planCleanup(data, title, learnedNames, checkpoint);
  return [...rows, ...topics];
}
