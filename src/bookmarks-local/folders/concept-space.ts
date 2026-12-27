import { STANDARD_CATEGORIES, TOPIC_LEXICON, tokenize } from "../../shared/bookmarks";
import { concepts, type Concept } from "./concept-catalog";
import type { SingleSignals } from "./single-signals";
import { channels, type Clue } from "./single-topics";

// These words identify a format, a platform or an account, not the subject.
// Keep the full dictionaries for exact label matching, but give noise no vote.
const noise = new Set(
  tokenize(
    "home time web online free best about help learn developer development guide support community platform service website portal welcome search document page new latest blog introduction user login account access data project source application apps open version product tool solutions software mobile world real work system article simple tips how this your teams video media password private http https google github gitlab youtube medium amazon facebook twitter online manage official top newsfeed",
  ),
);
const models: readonly Concept[] = [
  ...concepts,
  ...STANDARD_CATEGORIES.map((c) => ({ label: c.name, terms: c.keywords.join(" ") })),
];
const labelKey = (label: string) =>
  label.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ");
const byName = new Map(
  [...models.map((c) => c.label), ...TOPIC_LEXICON.map((e) => e.topic)].map((name) => [
    labelKey(name),
    name,
  ]),
);
const services = new Map(
  models.flatMap((c) => c.domains?.map((host) => [host, c.label] as const) ?? []),
);

export function conceptLabel(value: string) {
  return byName.get(labelKey(value));
}

// Each dimension represents one normalized word. The inverse document
// frequency is taken over the bundled concepts, never a remote corpus.
// Store normalized, sparse vectors by term to avoid scanning every concept
// for every bookmark, including on large imports.
function buildSpace() {
  const documents = models.map(({ label, terms }) => ({
    label,
    words: new Set(tokenize(terms).filter((term) => !noise.has(term))),
  }));
  const df = new Map<string, number>();
  for (const { words } of documents)
    for (const word of words) df.set(word, (df.get(word) ?? 0) + 1);
  const index = new Map<string, { idf: number; postings: Map<string, number> }>();
  for (const [term, n] of df)
    index.set(term, { idf: 1 + Math.log((1 + documents.length) / (n + 1)), postings: new Map() });
  for (const { label, words } of documents) {
    const norm = Math.hypot(...[...words].map((term) => index.get(term)!.idf));
    for (const word of words) {
      const dimension = index.get(word)!;
      dimension.postings.set(label, dimension.idf / norm);
    }
  }
  return index;
}
const space = buildSpace();

export interface TopicMatch {
  topic: string;
  reason: "related" | "service" | "known" | "recurring";
  clues: Clue[];
}
interface Score {
  dot: number;
  words: Set<string>;
  clues: Set<Clue>;
}
const weights = { title: 1, path: 0.75, host: 0.6 };

// Binary term frequency prevents repeated words or a duplicated title in
// the URL from acting as independent observations. Only page evidence
// contributes to the cosine. Context can reinforce but never invent a match.
export function compareConcepts(
  page: SingleSignals,
  anchors: ReadonlyMap<string, Clue>,
): TopicMatch | undefined {
  const vectors = new Map<string, Score>();
  const seen = new Set<string>();
  let square = 0;
  for (const field of channels) {
    for (const word of page[field]) {
      const dim = space.get(word);
      if (!dim) continue;
      const value = seen.has(word) ? 0 : weights[field] * dim.idf;
      seen.add(word);
      square += value * value;
      for (const [label, weight] of dim.postings) {
        const row = vectors.get(label) ?? {
          dot: 0,
          words: new Set<string>(),
          clues: new Set<Clue>(),
        };
        row.dot += value * weight;
        row.words.add(word);
        row.clues.add(field);
        vectors.set(label, row);
      }
    }
  }
  const service = services.get(page.domain);
  let winner: TopicMatch | undefined;
  let top = 0,
    second = 0;
  for (const [label, row] of vectors) {
    const anchor = anchors.get(label);
    const direct = row.clues.has("title");
    const corroborated = row.clues.size >= 2 && direct;
    if (!direct && !row.clues.has("host")) continue;
    if (
      row.words.size < 2 &&
      !(direct && anchor) &&
      !(corroborated && row.words.has(labelKey(label)))
    )
      continue;
    if (!direct && row.clues.size < 2) continue;
    const score = row.dot / Math.sqrt(square) + (anchor ? 0.07 : 0) + (service === label ? 0.1 : 0);
    if (score > top) {
      second = top;
      top = score;
      winner = {
        topic: label,
        reason: "related",
        clues: anchor ? [...row.clues, anchor] : [...row.clues],
      };
    } else second = Math.max(second, score);
  }
  if (winner && top >= 0.18 && top - second >= 0.055) return winner;
  return service ? { topic: service, reason: "service", clues: ["host"] } : undefined;
}
