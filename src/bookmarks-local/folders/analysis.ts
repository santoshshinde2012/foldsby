import { topicKey, type Topic } from "../../lib/bookmarks/topic-catalog";
import { brandExpansions } from "./brand-folders";
import { suggestionsForContext } from "./context-suggestions";
import { apiReference, proposedName, recognize, isPlaceholder } from "./naming";
import type { Vocabulary } from "./vocabulary";
import type { ManagerData, ManagerFolder } from "../../lib/bookmarks/manager";
import { BOOKMARK_LIMITS } from "../../shared/bookmark-settings";
import { original, type Draft } from "./drafts";
import { collectPatterns } from "./patterns";
import { editable, siblingKey } from "./refactor-plan";
import { suggestParents, type Signal } from "./structure";

type Library = ManagerData & { topics?: readonly Topic[]; contexts: ReadonlyMap<string, string> };
export interface Recommendation {
  id: string;
  pages: number;
  subject?: string;
  personal?: true;
  support?: number;
  name?: string;
  parentId?: string;
  requiresMove?: true;
  branch?: true;
  context?: string;
}
export const fields = ["name", "parentId", "context"] as const;
export const selectionKey = (id: string, field: (typeof fields)[number]) => id + ":" + field;

// Reserve both original and proposed destinations. Any subset of changes
// should be independently selectable, including moves without their renames.
function availableNames(folders: ManagerFolder[], rows: Recommendation[]) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const occupied = new Map<string, string | null>();
  function reserve(id: string, name: string, parentId: string) {
    const k = siblingKey({ id, name, parentId });
    if (!occupied.has(k)) occupied.set(k, id);
    else if (occupied.get(k) !== id) occupied.set(k, null);
  }
  for (const folder of folders) reserve(folder.id, folder.name, folder.parentId);
  for (const row of rows) {
    const folder = byId.get(row.id)!;
    if (row.parentId) reserve(row.id, folder.name, row.parentId);
    if (row.name) {
      reserve(row.id, row.name, folder.parentId);
      if (row.parentId) reserve(row.id, row.name, row.parentId);
    }
  }
  for (const row of rows) {
    if (!row.name) continue;
    const folder = byId.get(row.id)!;
    const name = row.name;
    const parents = row.parentId ? [row.parentId, folder.parentId] : [folder.parentId];
    if (
      parents.some(
        (parentId) =>
          occupied.get(siblingKey({ id: row.id, name, parentId })) !== row.id ||
          siblingKey({ id: row.id, name: byId.get(parentId)?.name ?? "", parentId }) ===
            siblingKey({ id: row.id, name, parentId }),
      )
    ) {
      if (row.pages === 1) delete row.context;
      delete row.name;
      delete row.requiresMove;
    }
  }
}

export async function analyzeLibrary(
  data: Library,
  language: string,
  checkpoint?: () => Promise<void>,
  learnedNames: readonly string[] = [],
): Promise<Recommendation[]> {
  const folders = data.folders.filter(editable);
  const patterns = await collectPatterns(
    data.bookmarks,
    new Set(folders.map((f) => f.id)),
    checkpoint,
  );
  const byId = new Map(data.folders.map((f) => [f.id, f]));
  const branches = new Set(data.folders.map((f) => f.parentId));
  const products = new Map<string, Vocabulary>();
  const signals = new Map<string, Signal>();
  const catalog = new Map(data.topics?.map((t) => [t.name, t]));
  for (const [id, p] of patterns) {
    const f = byId.get(id)!;
    const product = recognize(f, byId.get(f.parentId)?.name ?? "", p);
    if (product) products.set(id, product);
    const custom = p.personal && catalog.get(p.personal.label);
    if (
      custom &&
      !branches.has(id) &&
      (isPlaceholder(f) ||
        [custom.name, ...custom.aliases].some((name) => topicKey(name) === topicKey(f.name)))
    ) {
      const parent = custom.parent && catalog.get(custom.parent);
      const personalParents = new Set(parent ? [parent.name, ...parent.aliases].map(topicKey) : []);
      signals.set(id, { personalParents, pages: p.pages });
      continue;
    }
    const topic = p.topic ?? p.word;
    const reference = product?.reference || apiReference(f.name, p);
    if (topic || p.category || reference)
      signals.set(id, {
        ...(topic ? { topic: topic.label } : {}),
        ...(p.category ? { category: p.category.label } : {}),
        pages: p.pages,
        reference,
      });
  }
  const parents = suggestParents(data.folders, signals);
  const receiving = new Set(parents.values());
  const brands = await brandExpansions(
    byId,
    data.bookmarks,
    data.contexts,
    learnedNames,
    checkpoint,
  );
  const rows: Recommendation[] = [];
  for (const f of folders) {
    const p = patterns.get(f.id);
    const row: Recommendation = { id: f.id, pages: p?.pages ?? 0 };
    const product = products.get(f.id);
    const parentId = parents.get(f.id);
    const branch = branches.has(f.id);
    const brand = brands.get(f.id);
    if (brand && !branch && !receiving.has(f.id)) {
      rows.push({ id: f.id, ...brand, pages: 1, support: 1 });
      continue;
    }
    const proposed = proposedName({
      folder: f,
      branch: branch || receiving.has(f.id),
      pattern: p,
      product,
      destination: parentId ? byId.get(parentId)?.name : undefined,
      language,
    });
    const name = proposed?.name;
    if (
      name &&
      name !== f.name &&
      name.length <= BOOKMARK_LIMITS.MAX_FOLDER_NAME_CHARS &&
      !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(name)
    ) {
      row.name = name;
      if (proposed?.requiresMove) row.requiresMove = true;
    }
    if (branch) row.branch = true;
    if (parentId) row.parentId = parentId;
    const evidence = p?.topic ?? p?.word ?? p?.category ?? p?.terms[0];
    if (p?.personal && !branch && !receiving.has(f.id)) {
      row.personal = true;
      row.subject = p.personal.label;
      row.support = p.personal.count;
    } else if (product) {
      row.subject = product.label;
      row.support = product.support;
    } else if (evidence) {
      row.subject = evidence.label;
      row.support = evidence.count;
    }
    const context = suggestionsForContext(
      p,
      data.contexts.get(f.id) ?? "",
      f,
      product,
      branch || receiving.has(f.id),
    );
    if (context) row.context = context;
    if (fields.some((field) => row[field] !== undefined)) rows.push(row);
  }
  availableNames(data.folders, rows);
  return rows.filter((row) => fields.some((field) => row[field] !== undefined));
}

// Expansions based on one homepage need explicit opt-in, even when
// repeated-evidence suggestions in the same review start selected.
export function initiallySkipped(rows: readonly Recommendation[]) {
  const skipped = new Set<string>();
  for (const row of rows) {
    // Personal labels might contain private information. Keep every field
    // sourced from them optional until the user explicitly selects it.
    if (row.pages !== 1 && !row.personal) continue;
    for (const field of fields)
      if (row[field] !== undefined) skipped.add(selectionKey(row.id, field));
  }
  return skipped;
}

export function selectedDrafts(
  data: Library,
  rows: readonly Recommendation[],
  skipped: ReadonlySet<string>,
) {
  const drafts = new Map<string, Draft>();
  const byId = new Map(data.folders.map((f) => [f.id, f]));
  for (const row of rows) {
    const draft = original(byId.get(row.id)!, data.contexts);
    for (const field of fields) {
      if (field === "name" && row.requiresMove && skipped.has(selectionKey(row.id, "parentId")))
        continue;
      const value = row[field];
      if (value !== undefined && !skipped.has(selectionKey(row.id, field))) {
        draft[field] = value;
        drafts.set(row.id, draft);
      }
    }
  }
  return drafts;
}
