import { topicKey } from "../../lib/bookmarks/topic-catalog";
import { retainedChildren } from "./retain-children";
import type { ManagerFolder } from "../../lib/bookmarks/manager";
import {
  anchorFolder,
  nodeChain,
  STANDARD_CATEGORIES,
  tokenize,
  TOPIC_GROUPS,
  TOPIC_LEXICON,
} from "../../shared/bookmarks";
import { editable, siblingKey } from "./refactor-plan";

export type Signal = {
  personalParents?: ReadonlySet<string>;
  topic?: string;
  category?: string;
  reference?: boolean;
  pages?: number;
};

const label = (name: string) =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[\s_-]+/gu, " ");
const generic = new Set([
  "bookmarks",
  "collection",
  "folder",
  "imported bookmarks",
  "inbox",
  "links",
  "misc",
  "miscellaneous",
  "new folder",
  "other",
  "saved",
  "stuff",
  "uncategorized",
  "unsorted",
  "untitled",
  "untitled folder",
]);

// Only whole labels can name destinations. "Front End hiring" is more specific.
const names = new Map<string, string>();
for (const { name, aliases } of TOPIC_GROUPS)
  for (const alias of [name, ...aliases]) names.set(label(alias), name);
const topics = new Set(TOPIC_LEXICON.map(({ topic }) => topic));
for (const topic of topics) names.set(label(topic), topic);
const categories = new Set(STANDARD_CATEGORIES.map(({ name }) => name));
for (const name of categories) names.set(label(name), name);

// The bookmark lexicon stops at a reusable folder such as Front End. For
// a folder itself we can also suggest the broader category it belongs to.
const broader = new Map<string, string>();
for (const subject of [
  "Front End",
  "Back End",
  "Mobile",
  "DevOps",
  "Databases",
  "TypeScript",
  "JavaScript",
  "Python",
  "Rust",
  "Go",
  "Java",
  "Ruby on Rails",
  "PHP",
  ".NET",
  "CSS",
  "GraphQL",
  "Linux",
  "Git",
])
  broader.set(subject, "Development");
broader.set("Machine Learning", "AI & ML");
broader.set("Taxes", "Finance");
broader.set("Notion", "Productivity");
broader.set("Obsidian", "Productivity");

export function lineage(topic: string): string[] {
  const chain = nodeChain(topic);
  const category = chain.map((node) => broader.get(node)).find(Boolean);
  if (category) chain.push(category);
  return chain;
}

// Only the analyzer's actual topics establish a hierarchy. A recurring
// title word like "Platform" might instead refer to a train station.
function evidence({ topic, category }: Signal): string[] {
  const chain = topic && topics.has(topic) ? lineage(topic) : [];
  if (chain.length < 2 && category && categories.has(category)) chain.push(category);
  return chain;
}

function conflicts(name: string, chain: readonly string[]): boolean {
  const exact = names.get(label(name));
  if (exact) return !chain.includes(exact);
  return tokenize(name).some((word) => {
    const subject = names.get(word) ?? anchorFolder(word);
    return subject && !chain.includes(subject);
  });
}

const learning = new Set(["learning", "learn", "education", "courses", "tutorials", "study"]);
const referenceName =
  /^(?:docs?|documentation|references?)(?:\s*(?:&|and|\+|\/)\s*(?:docs?|documentation|references?))?$/u;

// Only exact topic names can absorb their own variants. "Vue3" can keep
// its examples, while a qualified label such as "Vue components" must be
// a leaf. No substring matches, guessed aliases or bare title-word matches.
function variant(title: string, signal: Signal, branch: boolean): boolean {
  if (!signal.topic || !topics.has(signal.topic)) return false;
  const topic = label(signal.topic);
  if (!title.startsWith(topic)) return false;
  const suffix = title.slice(topic.length);
  if (/^ *(?:v(?:ersion)? *)?\d{1,3}(?:\.\d{1,3}){0,2}$/u.test(suffix)) return true;
  if (branch || !/^[ :/|–—]+\p{L}/u.test(suffix)) return false;
  const words = tokenize(suffix);
  return words.length >= 2 || (words.length === 1 && (signal.pages ?? 0) >= 2);
}

interface Scope {
  root: string;
  // The nearest intentional container. Empty for loose folders.
  container: string;
  siblingsOnly?: true;
}

export function suggestParents(
  folders: readonly ManagerFolder[],
  signals: ReadonlyMap<string, Signal>,
): Map<string, string> {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const proposals = new Map<string, string>();
  if (!signals.size || byId.size !== folders.length) return proposals;

  // Resolve each branch once even if rows are not in traversal order.
  // Reject a missing, managed, cross-scope or unrelated ancestor.
  const scopes = new Map<string, Scope | null>();
  function contradicted(id: string, node: string) {
    const signal = signals.get(id);
    // A general reference folder is expected to span multiple subjects.
    if (node === "Reference" || (!signal?.category && !signal?.topic)) return false;
    return !evidence(signal).includes(node);
  }
  function resolve(folder: ManagerFolder): Scope | null {
    if (folder.unmodifiable || folder.folderType === "managed") return null;
    if (folder.depth === 0)
      return folder.parentId === "0" ? { root: folder.id, container: "" } : null;
    const parent = byId.get(folder.parentId);
    if (!parent || parent.depth + 1 !== folder.depth || parent.syncing !== folder.syncing)
      return null;
    const above = scope(parent);
    if (!above) return null;
    const title = label(parent.name);
    if (parent.depth === 0 || parent.untitled || generic.has(title)) return above;
    if (learning.has(title)) return { ...above, siblingsOnly: true };
    const container = names.get(title);
    if (!container || contradicted(parent.id, container)) return null;
    if (above.container && !lineage(container).includes(above.container)) return null;
    return { ...above, container };
  }
  function scope(folder: ManagerFolder): Scope | null {
    if (!scopes.has(folder.id)) scopes.set(folder.id, resolve(folder));
    return scopes.get(folder.id) ?? null;
  }

  // Index possible personal parents once, including duplicates and
  // protected siblings. Large imports can have thousands of loose leaves.
  const personalTargets = new Map<string, ManagerFolder | null>();
  const needsPersonal = Array.from(signals.values()).some((signal) => signal.personalParents?.size);
  const children = new Map<string, ManagerFolder[]>();
  for (const f of folders) {
    const list = children.get(f.parentId);
    if (list) list.push(f);
    else children.set(f.parentId, [f]);
  }

  // Only consider a whole version branch when the nested labels and
  // strong subject votes also fit. Never infer agreement from silence
  // on a named competing subject.
  function mixedBranch(id: string, chain: readonly string[]) {
    const pending = [...(children.get(id) ?? [])];
    const seen = new Set([id]);
    while (pending.length) {
      const child = pending.pop()!;
      if (seen.has(child.id) || conflicts(child.name, chain)) return true;
      seen.add(child.id);
      const topic = signals.get(child.id)?.topic;
      if (
        topic &&
        topics.has(topic) &&
        !chain.includes(topic) &&
        !lineage(topic).includes(chain[0]!)
      )
        return true;
      for (const next of children.get(child.id) ?? []) pending.push(next);
    }
    return false;
  }
  const protectedBranches = new Set<string>();
  const destinations = new Map<string, string | null>();
  const siblings = new Map<string, string | null>();
  const taken = new Set<string>();
  const key = (id: string, name: string) => JSON.stringify([id, name]);
  for (const folder of folders) {
    taken.add(siblingKey(folder));
    if (needsPersonal) {
      const slot = key(folder.parentId, topicKey(folder.name));
      personalTargets.set(slot, personalTargets.has(slot) ? null : folder);
    }
    // Reparenting a version folder moves its whole subtree. Mark ancestors
    // once so no proposal carries a protected or cross-scope child along.
    let parent = byId.get(folder.parentId);
    if (parent && (!editable(folder) || parent.syncing !== folder.syncing)) {
      while (parent && !protectedBranches.has(parent.id)) {
        protectedBranches.add(parent.id);
        parent = byId.get(parent.parentId);
      }
    }
    if (!editable(folder) || folder.untitled) continue;
    const title = label(folder.name);
    const node = referenceName.test(title) ? "Reference" : names.get(title);
    const location = scope(folder);
    if (!node || !location) continue;
    if (location.container && !lineage(node).includes(location.container)) continue;
    const candidate = contradicted(folder.id, node) ? null : folder.id;
    if (topics.has(node) && title === label(node)) {
      const slot = key(folder.parentId, node);
      siblings.set(slot, siblings.has(slot) ? null : candidate);
    }
    if (!location.siblingsOnly) {
      const slot = key(location.root, node);
      destinations.set(slot, destinations.has(slot) ? null : candidate);
    }
  }

  function destination(folder: ManagerFolder, signal: Signal): string | null | undefined {
    if (signal.personalParents) {
      // User-defined relationships only qualify a unique matching sibling.
      // Never jump out of a collection, create a folder or cross a sync boundary.
      if (children.has(folder.id) || !signal.personalParents.size) return;
      let target: ManagerFolder | undefined;
      for (const alias of signal.personalParents) {
        const candidate = personalTargets.get(key(folder.parentId, alias));
        if (candidate === undefined) continue;
        if (!candidate || target) return;
        target = candidate;
      }
      if (!target || !editable(target) || target.untitled || target.syncing !== folder.syncing)
        return;
      let parent = byId.get(folder.parentId);
      while (parent) {
        if (
          parent.unmodifiable ||
          parent.folderType === "managed" ||
          parent.syncing !== folder.syncing
        )
          return;
        if (parent.depth === 0) return parent.parentId === "0" ? target.id : undefined;
        const above = byId.get(parent.parentId);
        if (!above || above.depth + 1 !== parent.depth) return;
        parent = above;
      }
      return;
    }
    const location = scope(folder);
    if (!location || (signal.pages !== undefined && signal.pages < 2)) return;
    const title = label(folder.name);
    if (referenceName.test(title)) return;
    const chain = evidence(signal);
    const conflict = conflicts(folder.name, chain);

    // Direct siblings take priority, even inside a learning collection. An
    // ambiguous match is terminal, never a reason to leave that collection.
    const branch = children.has(folder.id);
    if (!conflict && signal.topic && variant(title, signal, branch)) {
      const sameParent = siblings.get(key(folder.parentId, signal.topic));
      if (sameParent !== undefined)
        return branch && mixedBranch(folder.id, chain) ? undefined : sameParent;
    }
    if (branch || location.siblingsOnly || location.container) return;

    // The analyzer verifies reference names against their sites or API
    // evidence. A word such as Ubuntu may independently suggest Linux.
    const own = names.get(title);
    if (signal.reference && (!own || topics.has(own))) {
      const reference = destinations.get(key(location.root, "Reference"));
      if (reference !== undefined) return reference;
    }
    if (conflict) return;
    const choices = signal.topic && topics.has(signal.topic) ? chain.slice(1) : chain;
    if (own && choices.includes(own)) return;
    for (const subject of choices) {
      if (subject === "Reference") continue;
      const target = destinations.get(key(location.root, subject));
      if (target !== undefined) return target;
    }
    return undefined;
  }

  // Reserve the original name even when the caller also proposes a rename.
  // The reviewer can choose a move independently of any other field.
  const reserved = new Map<string, string>();
  const stationary = new Set<string>();
  for (const folder of folders) {
    const signal = signals.get(folder.id);
    if (!signal || !editable(folder) || protectedBranches.has(folder.id)) continue;
    const target = destination(folder, signal);
    if (!target || target === folder.id || target === folder.parentId) continue;
    const slot = siblingKey({ id: folder.id, name: folder.name, parentId: target });
    if (taken.has(slot)) continue;
    const competing = reserved.get(slot);
    if (competing) proposals.delete(competing);
    else {
      proposals.set(folder.id, target);
      reserved.set(slot, folder.id);
      stationary.add(target);
    }
  }
  for (const id of stationary) proposals.delete(id);
  // Nesting under a stationary sibling keeps the entire branch in the
  // original collection whether this move is accepted or skipped.
  const leaving = new Set<string>();
  for (const [id, target] of proposals) {
    if (byId.get(id)!.parentId !== byId.get(target)!.parentId) leaving.add(id);
  }
  for (const id of retainedChildren(folders, leaving)) proposals.delete(id);
  return proposals;
}
