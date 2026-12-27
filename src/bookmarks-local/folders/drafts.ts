import type { ManagerFolder } from "../../lib/bookmarks/manager";
import type { FilingLearningChange } from "../../lib/bookmarks/db";
import { normalizeFolderName, type FilingRule } from "../../shared/bookmarks";
import type { FolderEdit } from "./refactor";

export type NameStyle = "spaces" | "case" | "lower";

export function normalizeName(name: string, style: NameStyle, language: string): string {
  const clean = name.trim().replace(/\s+/gu, " ");
  if (style === "lower") return clean.toLocaleLowerCase(language);
  if (style === "spaces") return clean;
  return clean
    .replace(/_+/gu, " ")
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/(^|[\s-])\p{L}/gu, (start) => start.toLocaleUpperCase(language));
}

export interface Draft extends FolderEdit {
  context: string;
}

export function original(folder: ManagerFolder, contexts: ReadonlyMap<string, string>): Draft {
  return {
    id: folder.id,
    name: folder.untitled ? "" : folder.name,
    parentId: folder.parentId,
    context: contexts.get(folder.id) ?? "",
  };
}

export function editsFor(
  folders: readonly ManagerFolder[],
  contexts: ReadonlyMap<string, string>,
  drafts: ReadonlyMap<string, Draft>,
) {
  const edits: FolderEdit[] = [];
  const keywords = new Map<string, string>();
  for (const folder of folders) {
    const draft = drafts.get(folder.id);
    if (!draft) continue;
    const start = original(folder, contexts);
    const name = draft.name === start.name ? start.name : draft.name.trim();
    if (name !== start.name || draft.parentId !== start.parentId)
      edits.push({ id: folder.id, name, parentId: draft.parentId });
    if (draft.context.trim() !== start.context) keywords.set(folder.id, draft.context.trim());
  }
  return { edits, keywords };
}

// The legacy ledger addresses folders by normalized names. Track identity
// across a rename, including swaps. Never reassign an ambiguous preference.
export function redirectedRules(
  folders: readonly ManagerFolder[],
  edits: readonly FolderEdit[],
  rules: readonly FilingRule[],
): FilingLearningChange[] {
  const names = new Map(edits.map((e) => [e.id, e.name]));
  const before = new Map<string, string[]>(),
    after = new Map<string, string[]>();
  const changed = new Set<string>();
  function index(table: Map<string, string[]>, key: string, id: string) {
    const current = table.get(key);
    if (current) current.push(id);
    else table.set(key, [id]);
  }
  for (const folder of folders) {
    if (folder.depth === 0 || folder.unmodifiable) continue;
    const next = names.get(folder.id) ?? folder.name;
    const oldKey = normalizeFolderName(folder.name),
      newKey = normalizeFolderName(next);
    index(before, oldKey, folder.id);
    index(after, newKey, folder.id);
    if (next !== folder.name) {
      changed.add(oldKey);
      changed.add(newKey);
    }
  }
  const changes: FilingLearningChange[] = [];
  for (const row of rules) {
    const key = normalizeFolderName(row.folderName);
    if (!changed.has(key)) continue;
    const ids = before.get(key) ?? [];
    const id = ids.length === 1 ? ids[0] : undefined;
    const name = id ? (names.get(id) ?? row.folderName) : undefined;
    const targets = name ? after.get(normalizeFolderName(name)) : undefined;
    const target =
      name && targets?.length === 1 && targets[0] === id ? { ...row, folderName: name } : null;
    if (target?.folderName === row.folderName) continue;
    changes.push({ scope: row.scope, key: row.key, before: row, after: target });
  }
  return changes;
}
