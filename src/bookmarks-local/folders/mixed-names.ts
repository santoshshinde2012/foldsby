import { canonicalBookmarkUrl } from "../../lib/bookmarks/dupes";
import { normalizeFolderName } from "../../shared/bookmarks";
import type { CleanupLibrary } from "./cleanup-signals";
import { broadName, type NameEvidence } from "./content-names";
import { isPlaceholder } from "./naming";
import {
  combinedName,
  isMixedCandidate,
  nativeTopics,
  pageSubject,
  topicLineage,
} from "./mixed-subjects";
import { editable } from "./refactor-plan";
import { singletonPathAllowed } from "./singleton-path";

interface Vote {
  branch: string;
  roots: Set<string>;
  subject?: string | undefined;
}

// A page can cover several topics, but gets one vote per root. No large
// subfolder can overrule the majority of the independent populated branches.
function umbrella(votes: Vote[]): NameEvidence | undefined {
  if (votes.length < 8) return;
  const sizes = new Map<string, number>();
  const tally = new Map<string, Map<string, number>>();
  for (const { branch, roots } of votes) {
    sizes.set(branch, (sizes.get(branch) ?? 0) + 1);
    for (const root of roots) {
      const counts = tally.get(root) ?? new Map<string, number>();
      counts.set(branch, (counts.get(branch) ?? 0) + 1);
      tally.set(root, counts);
    }
  }
  const outcomes: NameEvidence[] = [];
  for (const [name, counts] of tally) {
    let represented = 0,
      support = 0;
    for (const [id, count] of counts) {
      if (2 * count >= sizes.get(id)!) represented++;
      support += count;
    }
    if (represented >= 3 && represented * 2 > sizes.size && support * 3 >= 2 * votes.length)
      outcomes.push({ name, support, pages: votes.length });
  }
  return outcomes.length === 1 ? outcomes[0] : undefined;
}

function pair(votes: Vote[]): NameEvidence | undefined {
  const counts = new Map<string, number>();
  for (const { subject } of votes) if (subject) counts.set(subject, (counts.get(subject) ?? 0) + 1);
  const ranked = [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  const [a, b, c] = ranked;
  if (!a || !b || c || topicLineage(a[0]).includes(b[0]) || topicLineage(b[0]).includes(a[0]))
    return;
  const support = a[1] + b[1];
  if (support * 3 < votes.length * 2) return;
  return { name: combinedName(a[0], b[0]), pages: votes.length, support };
}

// Fallback only for broad names. Protect meaningful names, private context,
// learned paths and branches whose membership is already due to change.
export async function mixedNames(
  data: CleanupLibrary,
  moves: ReadonlyMap<string, string>,
  learned: readonly string[],
  checkpoint?: () => Promise<void>,
) {
  const result = new Map<string, NameEvidence>();
  const folders = new Map(data.folders.map((f) => [f.id, f]));
  const parents = new Set(data.folders.map((f) => f.parentId));
  const safe = singletonPathAllowed(folders, data.contexts, learned);
  const blocked = new Set([...moves.keys(), ...moves.values()]);
  const protectedNames = new Set(learned.map(normalizeFolderName));
  for (const page of data.bookmarks) if (page.unmodifiable) blocked.add(page.parentId);
  for (const f of [...data.folders].sort((a, b) => b.depth - a.depth)) {
    if (
      blocked.has(f.id) ||
      !editable(f) ||
      data.contexts.has(f.id) ||
      protectedNames.has(normalizeFolderName(f.name)) ||
      folders.get(f.parentId)?.syncing !== f.syncing
    ) {
      blocked.add(f.id);
      blocked.add(f.parentId);
    }
  }
  const candidates = new Set(
    data.folders
      .filter(
        (f) =>
          !blocked.has(f.id) &&
          isMixedCandidate(f) &&
          (broadName(f.name) || isPlaceholder(f)) &&
          (parents.has(f.id) ? f.totalCount >= 8 : broadName(f.name) && f.count >= 4),
      )
      .map((f) => f.id),
  );
  if (!candidates.size) return result;
  const paths = new Map<string, { id: string; branch: string }[]>();
  for (const f of [...data.folders].sort((a, b) => a.depth - b.depth)) {
    const path = (paths.get(f.parentId) ?? []).map((x) =>
      x.id === f.parentId ? { id: x.id, branch: f.id } : x,
    );
    if (candidates.has(f.id)) path.push({ id: f.id, branch: f.id });
    if (path.length) paths.set(f.id, path);
  }
  const evidence = new Map<string, Map<string, Vote>>();
  const entries = data.bookmarks.filter((b) => paths.has(b.parentId));
  for (let start = 0; start < entries.length; start += 512) {
    await checkpoint?.();
    for (const page of nativeTopics(entries.slice(start, start + 512))) {
      const key = canonicalBookmarkUrl(page.url);
      const roots = new Set<string>();
      for (const label of page.namingTopicNames ?? []) {
        const chain = topicLineage(label);
        // The format (e.g. a tutorial) does not identify the subject studied.
        if (chain.length > 1 && chain.at(-1) !== "Learning") roots.add(chain.at(-1)!);
      }
      const subject = pageSubject(page);
      for (const { id, branch } of paths.get(page.parentId)!) {
        const unique = evidence.get(id) ?? new Map<string, Vote>();
        const prior = unique.get(key);
        // A repeated URL cannot establish two independent branches or
        // supply conflicting title evidence for a proposed name.
        if (!prior) unique.set(key, { branch, roots, subject });
        else if (prior.branch !== branch || prior.subject !== subject)
          unique.set(key, { branch: "", roots: new Set() });
        evidence.set(id, unique);
      }
    }
  }
  for (const [id, unique] of evidence) {
    const votes = [...unique.values()];
    const suggestion = parents.has(id) ? umbrella(votes) : pair(votes);
    if (suggestion && safe(id, suggestion.name)) result.set(id, suggestion);
  }
  return result;
}
