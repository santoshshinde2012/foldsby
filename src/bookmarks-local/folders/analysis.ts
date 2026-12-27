import { MAX_CONTEXT_CHARS } from "../../lib/bookmarks/folder-context";
import type { ManagerData, ManagerFolder } from "../../lib/bookmarks/manager";
import { BOOKMARK_LIMITS } from "../../shared/bookmark-settings";
import { nodeChain, normalizeFolderName } from "../../shared/bookmarks";
import { original, normalizeName, type Draft } from "./drafts";
import { collectPatterns, type Pattern } from "./patterns";
import { editable, siblingKey } from "./refactor-plan";
import { suggestParents } from "./structure";

type Library = ManagerData & { contexts: ReadonlyMap<string, string> };
export interface Recommendation {
  id: string;
  pages: number;
  subject?: string;
  support?: number;
  name?: string;
  parentId?: string;
  context?: string;
}
export const fields = ["name", "parentId", "context"] as const;
export const selectionKey = (id: string, field: (typeof fields)[number]) => id + ":" + field;

// Generic labels can take a subject. Keep the user's meaning in all other
// names, including deliberate punctuation, acronyms and project identifiers.
const placeholder =
  /^(?:new folder|folder|collection|untitled(?: folder)?|stuff|misc(?:ellaneous)?|unsorted|links|bookmarks|other|temp|new|neuer ordner|nueva carpeta|carpeta nueva|nouveau dossier|nuova cartella|nieuwe map|nowy folder|nova pasta|новая папка|新しいフォルダ|新建文件夹|新資料夾|새 폴더|مجلد جديد|नया फ़ोल्डर)(?:[ \-_]*(?:\(\d+\)|\d+))?$/iu;

function proposedName(folder: ManagerFolder, pattern: Pattern | undefined, language: string) {
  const current = folder.name;
  if (folder.untitled || placeholder.test(current.trim())) {
    if (!pattern) return;
    const subject = pattern.topic ?? pattern.word ?? pattern.category;
    if (!subject) return;
    return subject === pattern.word
      ? normalizeName(subject.label, "case", language)
      : subject.label;
  }
  if (!folder.totalCount) return;
  // Fix obvious separator or spacing noise without losing words.
  if (current.includes("_") || current !== current.trim() || /\s{2}/u.test(current)) {
    return normalizeName(current, "case", language);
  }
  if (pattern?.topic && current.toLowerCase() === pattern.topic.label.toLowerCase())
    return pattern.topic.label;
  return undefined;
}

function suggestionsForContext(
  pattern: Pattern | undefined,
  current: string,
  folderName: string,
): string | undefined {
  if (!pattern) return;
  const candidates = pattern.terms.map((row) => row.label);
  if (pattern.topic) candidates.push(...nodeChain(pattern.topic.label).slice(1, 2));
  if (pattern.category) candidates.push(pattern.category.label);
  // Limit the ranked pool before excluding saved words, so rerunning this
  // analysis on an unchanged library cannot keep adding lower-ranked terms.
  const existing = new Set([folderName, ...current.split(/[,;،、\n]/u)].map(normalizeFolderName));
  const text =
    " " +
    (current + " " + folderName)
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\d.]+/gu, " ") +
    " ";
  let next = current;
  for (const term of candidates.slice(0, 5)) {
    const key = normalizeFolderName(term);
    if (existing.has(key) || text.includes(" " + term.toLowerCase() + " ")) continue;
    const value = next ? next + ", " + term : term;
    if (value.length > MAX_CONTEXT_CHARS) continue;
    existing.add(key);
    next = value;
  }
  return next === current ? undefined : next;
}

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
          normalizeFolderName(byId.get(parentId)?.name ?? "") === normalizeFolderName(name),
      )
    )
      delete row.name;
  }
}

export async function analyzeLibrary(
  data: Library,
  language: string,
  checkpoint?: () => Promise<void>,
): Promise<Recommendation[]> {
  const folders = data.folders.filter(editable);
  const patterns = await collectPatterns(
    data.bookmarks,
    new Set(folders.map((f) => f.id)),
    checkpoint,
  );
  const signals = new Map<string, { topic?: string; category?: string }>();
  for (const [id, p] of patterns) {
    const topic = p.topic ?? p.word;
    if (topic || p.category)
      signals.set(id, {
        ...(topic ? { topic: topic.label } : {}),
        ...(p.category ? { category: p.category.label } : {}),
      });
  }
  const parents = suggestParents(data.folders, signals);
  const rows: Recommendation[] = [];
  for (const f of folders) {
    const p = patterns.get(f.id);
    const row: Recommendation = { id: f.id, pages: p?.pages ?? 0 };
    const name = proposedName(f, p, language);
    if (
      name &&
      name !== f.name &&
      name.length <= BOOKMARK_LIMITS.MAX_FOLDER_NAME_CHARS &&
      !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(name)
    ) {
      row.name = name;
    }
    const parentId = parents.get(f.id);
    if (parentId) row.parentId = parentId;
    const evidence = p?.topic ?? p?.word ?? p?.category ?? p?.terms[0];
    if (evidence) {
      row.subject = evidence.label;
      row.support = evidence.count;
    }
    const context = suggestionsForContext(p, data.contexts.get(f.id) ?? "", f.name);
    if (context) row.context = context;
    if (fields.some((field) => row[field] !== undefined)) rows.push(row);
  }
  availableNames(data.folders, rows);
  return rows.filter((row) => fields.some((field) => row[field] !== undefined));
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
      const value = row[field];
      if (value !== undefined && !skipped.has(selectionKey(row.id, field))) {
        draft[field] = value;
        drafts.set(row.id, draft);
      }
    }
  }
  return drafts;
}
