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

type Signal = { topic?: string; category?: string };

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

function lineage(topic: string): string[] {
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

interface Scope {
  root: string;
  // The nearest intentional container. Empty for loose folders.
  container: string;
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
    return signal && !evidence(signal).includes(node);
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
    const container = names.get(title);
    if (!container || contradicted(parent.id, container)) return null;
    if (above.container && !lineage(container).includes(above.container)) return null;
    return { root: above.root, container };
  }
  function scope(folder: ManagerFolder): Scope | null {
    if (!scopes.has(folder.id)) scopes.set(folder.id, resolve(folder));
    return scopes.get(folder.id) ?? null;
  }

  const parents = new Set(folders.map((folder) => folder.parentId));
  const destinations = new Map<string, string | null>();
  const taken = new Set<string>();
  const key = (id: string, name: string) => JSON.stringify([id, name]);
  for (const folder of folders) {
    const title = label(folder.name);
    taken.add(siblingKey(folder));
    if (!editable(folder) || folder.untitled) continue;
    const node = names.get(title);
    const location = scope(folder);
    if (!node || !location) continue;
    if (location.container && !lineage(node).includes(location.container)) continue;
    const slot = key(location.root, node);
    const ambiguous = destinations.has(slot) || contradicted(folder.id, node);
    destinations.set(slot, ambiguous ? null : folder.id);
  }

  const reserved = new Map<string, string>();
  const stationary = new Set<string>();
  for (const folder of folders) {
    const signal = signals.get(folder.id);
    if (!signal || !editable(folder) || parents.has(folder.id)) continue;
    const location = scope(folder);
    if (!location || location.container) continue;
    const chain = evidence(signal);
    if (!chain.length || conflicts(folder.name, chain)) continue;
    const choices = signal.topic && topics.has(signal.topic) ? chain.slice(1) : chain;
    const title = label(folder.name);
    if (choices.includes(names.get(title) ?? "")) continue;
    for (const subject of choices) {
      const target = destinations.get(key(location.root, subject));
      if (target === undefined) continue;
      // Ambiguous nearest matches and collisions never justify guessing a
      // different destination. Competing moves lose together, in either order.
      if (!target || target === folder.id || target === folder.parentId) break;
      const slot = siblingKey({ id: folder.id, name: folder.name, parentId: target });
      if (taken.has(slot)) break;
      const competing = reserved.get(slot);
      if (competing) proposals.delete(competing);
      else {
        proposals.set(folder.id, target);
        reserved.set(slot, folder.id);
        stationary.add(target);
      }
      break;
    }
  }
  for (const id of stationary) proposals.delete(id);
  return proposals;
}
