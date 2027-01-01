import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { softwareDesignTopics } from "../../lib/bookmarks/software-design";
import { TOPIC_LEXICON } from "../../shared/bookmarks";
import { normalizeName } from "./drafts";
import { isPlaceholder } from "./naming";
import type { Pattern } from "./patterns";
import { editable } from "./refactor-plan";
import { lineage } from "./structure";

const broad =
  /^(?:dev|developer|learn|learning|resources?|reading|read later|saved|inbox|imported bookmarks|uncategorized|articles?|tutorials?|references?|guides?|tools?|collection|archive|study|courses?|bookmarks? to read)$/iu;
export const broadName = (name: string) => broad.test(name.trim());
const software = new Map<string, string>(
  softwareDesignTopics.map(([name, parent]) => [name, parent]),
);
const known = new Map(
  [...TOPIC_LEXICON.map((t) => t.topic), ...software.keys()].map((t) => [t.toLowerCase(), t]),
);

function subjects(topic: string) {
  const parent = software.get(topic);
  return parent ? [topic, parent] : lineage(topic);
}

export interface NameEvidence {
  name: string;
  support: number;
  pages: number;
}

// Preserve project labels and meaningful qualifiers. Replacing a specific
// taxonomy label requires unanimous evidence for an unrelated subject.
export function existingName(
  folder: ManagerFolder,
  pattern: Pattern,
  language: string,
): NameEvidence | undefined {
  const { pages, topic, word } = pattern;
  if (broadName(folder.name)) {
    const winner = topic ?? word;
    if (winner)
      return {
        name: topic ? winner.label : normalizeName(winner.label, "case", language),
        support: winner.count,
        pages,
      };
  }
  const old = known.get(folder.name.trim().toLowerCase());
  if (
    !old ||
    !topic ||
    pages < 3 ||
    topic.count !== pages ||
    subjects(topic.label).includes(old) ||
    subjects(old).includes(topic.label)
  )
    return;
  return { name: topic.label, support: pages, pages };
}

type Pages = Map<string, readonly string[]>;
interface Summary {
  pages: Pages;
  candidates: string[];
}

function summarize(pages: Pages, allowed?: ReadonlySet<string>): Summary {
  const counts = new Map<string, number>();
  for (const chain of pages.values()) {
    for (const label of chain) {
      if (!allowed || allowed.has(label)) counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  // Each chain runs from the specific subject to its ancestors. Prefer
  // the most specific subject that represents every part of this folder.
  const candidates = [...counts.keys()]
    .filter((label) => counts.get(label)! * 3 >= pages.size * 2)
    .sort((a, b) => subjects(b).length - subjects(a).length || a.localeCompare(b));
  return { pages, candidates };
}

function combine(parts: Summary[]): Summary {
  if (parts.length === 1) return parts[0]!;
  const pages: Pages = new Map();
  const common = new Set(parts[0]?.candidates);
  for (const part of parts) {
    for (const name of common) if (!part.candidates.includes(name)) common.delete(name);
    for (const [url, chain] of part.pages) {
      const previous = pages.get(url);
      pages.set(url, previous ? previous.filter((term) => chain.includes(term)) : chain);
    }
  }
  return summarize(pages, common);
}

// Gather evidence while the existing scan is already classifying each page.
// Only native titles and public hosts enter the rollup. It cannot feed
// keywords, private topic labels or proposed moves back into classification.
export function branchEvidence(folders: readonly ManagerFolder[]) {
  // Flat libraries need no subtree maps. Only retain page keys below a
  // branch whose label could change, independent of input traversal order.
  const parents = new Set(folders.map((folder) => folder.parentId));
  const relevant = new Set<string>();
  const ordered = [...folders].sort((a, b) => a.depth - b.depth);
  for (const f of ordered) {
    if (
      relevant.has(f.parentId) ||
      (editable(f) && parents.has(f.id) && (isPlaceholder(f) || broadName(f.name)))
    )
      relevant.add(f.id);
  }
  const direct = new Map<string, Pages>();
  function observe(id: string, url: string, topic?: string, category?: string) {
    if (!relevant.has(id)) return;
    const entries = direct.get(id) ?? new Map<string, readonly string[]>();
    entries.set(url, topic ? subjects(topic) : category ? [category] : []);
    direct.set(id, entries);
  }
  async function infer(moves: ReadonlyMap<string, string>, checkpoint?: () => Promise<void>) {
    const result = new Map<string, NameEvidence>();
    const children = new Map<string, Summary[]>();
    const blocked = new Set(moves.values());
    const byId = new Map(folders.map((f) => [f.id, f]));
    for (let i = ordered.length - 1; i >= 0; i--) {
      const f = ordered[i]!;
      if (!relevant.has(f.id)) continue;
      if (checkpoint && i % 128 === 0) await checkpoint();
      const parent = byId.get(f.parentId);
      if (!parent) continue;
      const parts = children.get(f.id) ?? [];
      children.delete(f.id);
      const own = direct.get(f.id);
      if (
        !editable(f) ||
        f.syncing !== parent.syncing ||
        blocked.has(f.id) ||
        moves.has(f.id) ||
        (!own && (!parts.length || f.count > 0))
      ) {
        blocked.add(parent.id);
        continue;
      }
      const branch = parts.length > 0;
      if (own) parts.push(summarize(own));
      const summary = combine(parts);
      if (
        branch &&
        parts.length > 1 &&
        summary.pages.size >= 2 &&
        (isPlaceholder(f) || broadName(f.name))
      ) {
        const [name, runnerUp] = summary.candidates;
        if (name && (!runnerUp || subjects(name).length > subjects(runnerUp).length)) {
          let support = 0;
          for (const chain of summary.pages.values()) if (chain.includes(name)) support++;
          result.set(f.id, { name, support, pages: summary.pages.size });
        }
      }
      if (!relevant.has(parent.id)) continue;
      const siblings = children.get(parent.id) ?? [];
      siblings.push(summary);
      children.set(parent.id, siblings);
    }
    return result;
  }
  return { observe, infer };
}
