import { canonicalBookmarkUrl } from "../../lib/bookmarks/dupes";
import { normalizeFolderName } from "../../shared/bookmarks";
import type { CleanupLibrary } from "./cleanup-signals";
import type { CleanupPlan, CleanupOperation } from "./cleanup-plan";
import { isMixedCandidate, nativeTopics, pageSubject } from "./mixed-subjects";
import { developerGroups, inspectorAddress } from "./developer-groups";
import { singletonPathAllowed } from "./singleton-path";
import { editable } from "./refactor-plan";

export interface MixedGroup {
  name: string;
  parentId: string;
  members: string[];
}

// Only repeated, independent subjects qualify. Unclassified pages, private
// hosts and ambiguous copies stay exactly where the user put them.
export function mixedGroups(data: CleanupLibrary, learnedNames: readonly string[]): MixedGroup[] {
  const folders = new Map(data.folders.map((f) => [f.id, f]));
  const safe = singletonPathAllowed(folders, data.contexts, learnedNames);
  const chosen = new Set<string>();
  const blocked = new Set<string>();
  const children = new Map<string, Set<string>>();
  for (const f of data.folders) {
    if (f.count >= 4 && editable(f) && isMixedCandidate(f) && safe(f.id, f.name)) chosen.add(f.id);
    const names = children.get(f.parentId) ?? new Set<string>();
    names.add(normalizeFolderName(f.name));
    children.set(f.parentId, names);
    if (
      f.unmodifiable ||
      f.folderType === "managed" ||
      folders.get(f.parentId)?.syncing !== f.syncing
    )
      blocked.add(f.parentId);
  }
  const pages = data.bookmarks.filter((p) => chosen.has(p.parentId));
  for (const p of pages) if (p.unmodifiable) blocked.add(p.parentId);
  // Build the vocabulary matcher once across all candidate folders.
  const classified = nativeTopics(pages.filter((p) => !blocked.has(p.parentId)));
  const subjects = new Map(classified.map((p) => [p.id, pageSubject(p)]));
  const siblings = new Map<string, typeof pages>();
  for (const p of pages) {
    if (blocked.has(p.parentId) || (!subjects.has(p.id) && !inspectorAddress(p.url))) continue;
    const list = siblings.get(p.parentId) ?? [];
    list.push(p);
    siblings.set(p.parentId, list);
  }
  const result: MixedGroup[] = [];
  for (const [parentId, direct] of siblings) {
    const parent = folders.get(parentId)!;
    // Neither side of a duplicate pair may move. Different tabs of the
    // inspector are still the same tool.
    const unique = new Map<string, (typeof direct)[number] | null>();
    for (const p of direct) {
      const key = !subjects.has(p.id) ? "chrome://inspect" : canonicalBookmarkUrl(p.url);
      unique.set(key, unique.has(key) ? null : p);
    }
    const eligible = [...unique.values()].filter((p) => p !== null);
    const bucket = new Map<string, string[]>();
    for (const p of eligible) {
      const name = subjects.get(p.id);
      if (!name) continue;
      const ids = bucket.get(name) ?? [];
      ids.push(p.id);
      bucket.set(name, ids);
    }
    const groups = [...bucket].filter(([, ids]) => ids.length >= 2);
    const placed = new Set(groups.flatMap(([, ids]) => ids));
    groups.push(
      ...developerGroups(
        parent.name,
        eligible.filter((p) => !placed.has(p.id)),
      ),
    );
    if (groups.length < 2) continue;
    const taken = new Set(children.get(parentId));
    taken.add(normalizeFolderName(parent.name));
    for (const [name, members] of groups) {
      const key = normalizeFolderName(name);
      if (taken.has(key) || !safe(parentId, name)) continue;
      taken.add(key);
      result.push({ name, parentId, members });
    }
  }
  return result;
}

function steps(g: MixedGroup): CleanupOperation[] {
  const key = "mixed:" + g.members[0];
  return [
    { type: "create", key, title: g.name, parentId: g.parentId, mixed: true },
    ...g.members.map((id) => ({ type: "move" as const, id, parentId: key })),
  ];
}

export function planMixedGroups(data: CleanupLibrary, chosen: readonly MixedGroup[]): CleanupPlan {
  const operations = chosen.flatMap(steps);
  validateMixedOperations(data, operations, []);
  return { operations, removesEmpty: false };
}

// Rebuild from the locked snapshot, including learned names. Validate every
// step and group boundary, even for a single approved group from a larger list.
export function validateMixedOperations(
  data: CleanupLibrary,
  operations: readonly CleanupOperation[],
  learnedNames: readonly string[],
) {
  const valid = new Map(mixedGroups(data, learnedNames).map((g) => ["mixed:" + g.members[0], g]));
  if (!operations.length) throw new Error("stale");
  let i = 0;
  while (i < operations.length) {
    const first = operations[i]!;
    if (first.type !== "create" || !first.mixed || first.native) throw new Error("stale");
    const group = valid.get(first.key);
    if (!group || first.title !== group.name || first.parentId !== group.parentId)
      throw new Error("stale");
    valid.delete(first.key);
    i++;
    for (const id of group.members) {
      const move = operations[i++];
      if (move?.type !== "move" || move.id !== id || move.parentId !== first.key)
        throw new Error("stale");
    }
  }
}
