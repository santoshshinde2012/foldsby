import { canonicalBookmarkUrl } from "../../lib/bookmarks/dupes";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { eligibleSaveUrl } from "../suggestions/eligibility";
import type { CleanupLibrary } from "./cleanup-signals";
import { compareConcepts } from "./concept-space";
import { inverseFolderFrequency } from "./folder-frequency";
import { createPredictionGraph } from "./prediction-graph";
import { singleSignals, type SingleSignals } from "./single-signals";
import { subjectOf, usefulWord, type Clue } from "./single-topics";
import { singletonPathAllowed } from "./singleton-path";

type Checkpoint = () => Promise<void>;
const trainingLimit = 32;
const maxPostings = 128;
const siteWeight = 1.5;
const noAnchors = new Map<string, Clue>();

// A page links to its site, filtered host labels, a topic and safe words.
// A title copied into a slug gets one vote. Folder membership is the label
// for training only, never a dimension in the vector.
function features(page: SingleSignals) {
  const edges = new Map<string, number>([["site:" + page.domain, siteWeight]]);
  for (const term of page.host) if (term.length >= 3) edges.set("host:" + term, siteWeight);
  const topic = subjectOf(page)?.name ?? compareConcepts(page, noAnchors)?.topic;
  if (topic) edges.set("topic:" + topic, 1.5);
  for (const term of page.path) if (usefulWord(term)) edges.set("word:" + term, 0.75);
  for (const term of page.title) if (usefulWord(term)) edges.set("word:" + term, 1);
  return { edges, topic };
}

type Vector = Map<string, number>;
interface Dimension {
  documents: number;
  // Only host labels need to distinguish a single site from several.
  soleSite?: string | null;
  weights: Vector;
}
function increment(vector: Vector, key: string, amount: number) {
  vector.set(key, (vector.get(key) ?? 0) + amount);
}

// Several labels can refer to the same site. Count it once and abstain
// from alias matching if different labels point to different sites.
function uniqueSite(query: Vector, aliases: ReadonlyMap<string, string>) {
  let match: string | undefined;
  for (const key of query.keys()) {
    const site = aliases.get(key);
    if (!site) continue;
    if (match && match !== site) return;
    match = site;
  }
  return match;
}

interface Leader {
  id: string;
  top: number;
  second: number;
}
function record(leader: Leader, id: string, score: number) {
  if (score > leader.top) {
    leader.second = leader.top;
    leader.top = score;
    leader.id = id;
  } else leader.second = Math.max(leader.second, score);
}

function winner(leader?: Leader) {
  return leader && leader.top - leader.second > 1e-10 ? leader.id : undefined;
}

// The caller supplies one sync scope with disjoint, safe training pages.
// The fitted index retains aggregate weights and unambiguous site aliases.
export async function fitFolderPredictor(
  training: ReadonlyMap<string, readonly SingleSignals[]>,
  checkpoint?: Checkpoint,
) {
  const index = new Map<string, Dimension | null>();
  const baseline = new Map<string, Leader>();
  const graph = createPredictionGraph(training.size, maxPostings);
  let pages = 0;
  for (const [id, examples] of training) {
    const sites: Vector = new Map();
    for (const page of examples) {
      if (checkpoint && pages % 128 === 0) await checkpoint();
      pages++;
      increment(sites, page.domain, 1);
      const { edges, topic } = features(page);
      graph.add(id, examples.length, page, topic);
      for (const [key, weight] of edges) {
        let dim = index.get(key);
        if (dim === null) continue;
        if (!dim) {
          dim = { documents: 0, weights: new Map() };
          index.set(key, dim);
        }
        if (key.startsWith("host:")) {
          if (!dim.documents) dim.soleSite = page.domain;
          else if (dim.soleSite !== page.domain) dim.soleSite = null;
        }
        dim.documents++;
        increment(dim.weights, id, weight);
        // Drop the whole hub, never keep a biased prefix of its neighbors.
        if (dim.weights.size > maxPostings) index.set(key, null);
      }
    }
    for (const [site, count] of sites) {
      const leader = baseline.get(site) ?? { id: "", top: 0, second: 0 };
      record(leader, id, count);
      baseline.set(site, leader);
    }
  }

  // Weight by how many competing folders a feature reaches. Folder size
  // cancels under normalization, and every candidate shares the query norm.
  // Fold both IDF factors into each posting for sparse cosine ranking.
  const aliases = new Map<string, string>();
  const square: Vector = new Map();
  let work = 0;
  for (const [key, dim] of index) {
    if (checkpoint && work++ % 1024 === 0) await checkpoint();
    if (!dim || dim.documents === pages) {
      index.delete(key);
      continue;
    }
    // A label seen on just one site would duplicate that site's vote.
    // Reuse its posting only for unseen hosts, after repeated evidence.
    if (dim.soleSite) {
      if (dim.documents >= 2) aliases.set(key, "site:" + dim.soleSite);
      index.delete(key);
      continue;
    }
    const idf = inverseFolderFrequency(training.size, dim.weights.size);
    for (const [id, tf] of dim.weights) {
      increment(square, id, (tf * idf) ** 2);
      dim.weights.set(id, tf * idf * idf);
    }
  }

  return (page: SingleSignals) => {
    const scores: Vector = new Map();
    const { edges: query, topic } = features(page);
    if (!baseline.has(page.domain)) {
      const site = uniqueSite(query, aliases);
      if (site) query.set(site, siteWeight);
    }
    for (const [key, weight] of query) {
      const dim = index.get(key);
      if (!dim) continue;
      for (const [id, posting] of dim.weights) increment(scores, id, posting * weight);
    }
    for (const [id, dot] of scores) scores.set(id, dot / Math.sqrt(square.get(id)!));
    for (const [id, boost] of graph.evidence(page, topic, scores)) increment(scores, id, boost);
    const leader = { id: "", top: 0, second: 0 };
    for (const [id, score] of scores) record(leader, id, score);
    return { folderId: winner(leader), baselineId: winner(baseline.get(page.domain)) };
  };
}

interface Sample {
  id: string;
  dateAdded: number;
  signals: SingleSignals;
}
function newer(a: Pick<Sample, "id" | "dateAdded">, b: Sample) {
  return a.dateAdded > b.dateAdded || (a.dateAdded === b.dateAdded && a.id > b.id);
}

async function sampleLibrary(
  data: CleanupLibrary,
  learnedNames: readonly string[],
  checkpoint?: Checkpoint,
) {
  await checkpoint?.();
  const folders = new Map(data.folders.map((folder) => [folder.id, folder]));
  const allowed = singletonPathAllowed(folders, data.contexts, learnedNames);
  const selected = new Map<string, Sample[]>();
  const scopes = new Map<boolean | undefined, Map<string, Sample[]>>();
  for (const [i, folder] of data.folders.entries()) {
    if (checkpoint && i > 0 && i % 256 === 0) await checkpoint();
    if (folder.count >= 3 && allowed(folder.id, "")) selected.set(folder.id, []);
  }
  if (selected.size < 2) return scopes;
  // A conflicting copy in another folder must also remove the first copy.
  // Do this before applying any sample limit or choosing the holdout.
  const unique = new Map<string, ManagerBookmark | null>();
  for (const [i, bm] of data.bookmarks.entries()) {
    if (checkpoint && i % 128 === 0) await checkpoint();
    if (!eligibleSaveUrl(bm.url)) continue;
    const key = canonicalBookmarkUrl(bm.url);
    unique.set(key, unique.has(key) || bm.unmodifiable ? null : bm);
  }
  let work = 0;
  for (const page of unique.values()) {
    if (checkpoint && work++ % 128 === 0) await checkpoint();
    if (!page) continue;
    const sample = selected.get(page.parentId);
    if (!sample || (sample.length > trainingLimit && !newer(page, sample[trainingLimit]!)))
      continue;
    const signals = singleSignals(page);
    if (!signals || signals.redactedPath) continue;
    const at = sample.findIndex((other) => newer(page, other));
    sample.splice(at < 0 ? sample.length : at, 0, {
      id: page.id,
      dateAdded: page.dateAdded,
      signals,
    });
    if (sample.length > trainingLimit + 1) sample.pop();
  }
  for (const [id, sample] of selected) {
    if (sample.length < 3) continue;
    const key = folders.get(id)!.syncing;
    const scope = scopes.get(key) ?? new Map<string, Sample[]>();
    scope.set(id, sample);
    scopes.set(key, scope);
  }
  return scopes;
}

/** Hold out each folder's newest eligible page before learning any weights.
 * Evaluate both models on every holdout, counting abstentions as misses. */
export async function benchmarkPredictions(
  data: CleanupLibrary,
  checkpoint?: Checkpoint,
  learnedNames: readonly string[] = [],
) {
  const result = { tested: 0, correct: 0, baselineCorrect: 0 };
  const scopes = await sampleLibrary(data, learnedNames, checkpoint);
  for (const scope of scopes.values()) {
    if (scope.size < 2) continue;
    const training = new Map<string, SingleSignals[]>();
    for (const [id, sample] of scope)
      training.set(
        id,
        sample.slice(1).map((row) => row.signals),
      );
    const predict = await fitFolderPredictor(training, checkpoint);
    for (const [id, sample] of scope) {
      if (checkpoint && result.tested % 32 === 0) await checkpoint();
      const { folderId, baselineId } = predict(sample[0]!.signals);
      result.tested++;
      if (folderId === id) result.correct++;
      if (baselineId === id) result.baselineCorrect++;
    }
  }
  return result;
}
