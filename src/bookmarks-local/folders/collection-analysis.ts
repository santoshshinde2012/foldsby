import { reviewCleanup, type ReviewRow } from "./cleanup";
import type { CollectionTitle } from "./cleanup-groups";
import type { CleanupLibrary } from "./cleanup-signals";
import { rankCollections, type GroupEvidence } from "./collection-graph";
import { benchmarkPredictions } from "./folder-prediction";
import { mixedGroups } from "./mixed-groups";
import { nativeCollections } from "./native-collections";
import { smartCollections } from "./smart-collections";
import { topicKeywords } from "./topic-keywords";

export interface CollectionAnalysis {
  bookmarks: number;
  folders: number;
  emptyFolders: number;
  singletons: number;
  elapsedMs: number;
  evidence: ReadonlyMap<string, GroupEvidence>;
  benchmark: Awaited<ReturnType<typeof benchmarkPredictions>>;
}

export type ReviewItem = ReviewRow & { keyword?: string };
export type CollectionScan = Awaited<ReturnType<typeof analyzeCollections>>;

// Build all projections from one immutable Chrome snapshot. A benchmark
// describes prediction on existing folders. It never authorizes a move.
export async function analyzeCollections(
  data: CleanupLibrary,
  title: CollectionTitle,
  learnedNames: readonly string[],
  checkpoint?: () => Promise<void>,
) {
  const start = performance.now();
  const rows = await reviewCleanup(data, title, learnedNames, checkpoint);
  const keywords = topicKeywords(data, rows, learnedNames);
  const items: ReviewItem[] = rows.map((row) => {
    const keyword = row.kind === "semantic" && row.topic ? keywords.get(row.source) : undefined;
    return keyword ? { ...row, keyword } : row;
  });
  const smart = await smartCollections(data, rows, learnedNames, checkpoint);
  const mixed = mixedGroups(data, learnedNames);
  await checkpoint?.();
  const candidates = await nativeCollections(data, smart, learnedNames, checkpoint);
  const { ranked, evidence } = await rankCollections(data, candidates, checkpoint);
  const benchmark = await benchmarkPredictions(data, checkpoint, learnedNames);
  const parents = new Set(data.folders.map((f) => f.parentId));
  let folders = 0,
    emptyFolders = 0,
    singletons = 0;
  for (const folder of data.folders) {
    if (!folder.depth) continue;
    folders++;
    if (parents.has(folder.id)) continue;
    if (!folder.count) emptyFolders++;
    if (folder.count === 1) singletons++;
  }
  const analysis: CollectionAnalysis = {
    bookmarks: data.bookmarks.length,
    folders,
    emptyFolders,
    singletons,
    elapsedMs: Math.round(performance.now() - start),
    evidence,
    benchmark,
  };
  return { items, native: ranked, smart, mixed, analysis };
}
