import type { CleanupLibrary } from "./cleanup-signals";
import type { NativeCollection } from "./native-collections";
import { singleSignals } from "./single-signals";
import { usefulWord } from "./single-topics";

export interface GroupEvidence {
  sites: number;
  topics: number;
  crossings: number;
}

interface Document {
  site: string;
  features: Set<string>;
}

// Group -> member folder -> page -> topic, site and safe terms. The
// reverse term index only needs document frequencies, scoped by store.
// Keep site evidence separate so repeated hosts never boost similarity.
function describe(site: string, topic: string, words: Iterable<string>): Document {
  const features = new Set(["topic:" + topic]);
  for (const word of words) if (usefulWord(word)) features.add("word:" + word);
  return { site, features };
}

interface Corpus {
  size: number;
  frequency: Map<string, number>;
}

// Sum the dot products with earlier unit vectors as we go. This is the
// mean pairwise cosine without generating a quadratic list of pairs.
async function similarity(
  pages: readonly Document[],
  corpus: Corpus,
  checkpoint?: () => Promise<void>,
) {
  const totals = new Map<string, number>();
  let sum = 0;
  for (const [i, { features }] of pages.entries()) {
    if (checkpoint && i > 0 && i % 128 === 0) await checkpoint();
    const weights = new Map<string, number>();
    let squared = 0;
    for (const key of features) {
      const weight = 1 + Math.log((1 + corpus.size) / (1 + corpus.frequency.get(key)!));
      squared += weight * weight;
      weights.set(key, weight);
    }
    const length = Math.sqrt(squared);
    for (const [key, weight] of weights) {
      const current = weight / length;
      const prior = totals.get(key) ?? 0;
      sum += current * prior;
      totals.set(key, prior + current);
    }
  }
  return (2 * sum) / (pages.length * (pages.length - 1));
}

// Rank only complete, already validated proposals. This layer cannot
// create an operation, choose a new destination or change group membership.
export async function rankCollections(
  data: Pick<CleanupLibrary, "folders" | "bookmarks">,
  groups: readonly NativeCollection[],
  checkpoint?: () => Promise<void>,
) {
  const evidence = new Map<string, GroupEvidence>();
  if (!groups.length) return { ranked: [], evidence };
  const roots = new Map<string, string>();
  const stores = new Map<string, boolean | undefined>();
  // projectTree yields parents before children.
  for (const [i, f] of data.folders.entries()) {
    if (checkpoint && i % 256 === 0) await checkpoint();
    roots.set(f.id, f.depth === 0 ? f.id : roots.get(f.parentId)!);
    stores.set(f.id, f.syncing);
  }
  const topics = new Map<string, string>();
  for (const group of groups) for (const m of group.members) topics.set(m.id, m.topic);
  const corpora = new Map<boolean | undefined, Corpus>();
  const pages = new Map<string, Document>();
  for (const [i, b] of data.bookmarks.entries()) {
    if (checkpoint && i % 128 === 0) await checkpoint();
    const topic = topics.get(b.parentId);
    if (!topic) continue;
    const signals = singleSignals(b);
    if (!signals) throw new Error("stale");
    const document = describe(signals.domain.split(".").slice(-2).join("."), topic, [
      ...signals.title,
      ...signals.path,
    ]);
    const scope = stores.get(b.parentId);
    const corpus = corpora.get(scope) ?? { size: 0, frequency: new Map<string, number>() };
    for (const feature of document.features)
      corpus.frequency.set(feature, (corpus.frequency.get(feature) ?? 0) + 1);
    corpus.size++;
    corpora.set(scope, corpus);
    pages.set(b.parentId, document);
  }
  const scores = [];
  for (const group of groups) {
    await checkpoint?.();
    const scope = stores.get(group.parentId);
    const documents = group.members.map(({ id }) => {
      const page = pages.get(id);
      if (!page || stores.get(id) !== scope) throw new Error("stale");
      return page;
    });
    const counts = {
      sites: new Set(documents.map((page) => page.site)).size,
      topics: new Set(group.members.map((m) => m.topic)).size,
      crossings: group.members.filter((m) => roots.get(m.id) !== roots.get(group.parentId)).length,
    };
    evidence.set(group.members[0]!.id, counts);
    scores.push({
      group,
      ...counts,
      cohesion: await similarity(documents, corpora.get(scope)!, checkpoint),
    });
  }
  scores.sort((a, b) => a.crossings - b.crossings || b.cohesion - a.cohesion || b.sites - a.sites);
  return { ranked: scores.map((row) => row.group), evidence };
}
