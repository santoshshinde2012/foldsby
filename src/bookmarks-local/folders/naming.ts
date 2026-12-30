import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { normalizeName } from "./drafts";
import type { Pattern } from "./patterns";
import { vocabulary, type Vocabulary } from "./vocabulary";

// Generic labels can take a subject. Keep the user's meaning in all other
// names, including deliberate punctuation, acronyms and project identifiers.
const placeholder =
  /^(?:new folder|folder|collection|untitled(?: folder)?|stuff|misc(?:ellaneous)?|unsorted|links|bookmarks|other|temp|new|neuer ordner|nueva carpeta|carpeta nueva|nouveau dossier|nuova cartella|nieuwe map|nowy folder|nova pasta|новая папка|新しいフォルダ|新建文件夹|新資料夾|새 폴더|مجلد جديد|नया फ़ोल्डर)(?:[ \-_]*(?:\(\d+\)|\d+))?$/iu;

export function isPlaceholder(folder: ManagerFolder) {
  return folder.untitled || placeholder.test(folder.name.trim());
}

const collection =
  /^(learn|learning|tutorials?|courses?|resources?|tools?|docs|guides?|development|software|programming|education|study)$/i;
export function recognize(
  folder: ManagerFolder,
  parent: string,
  pattern: Pattern,
): Vocabulary | undefined {
  const label = folder.name.trim();
  if (placeholder.test(label)) return undefined;
  const direct = vocabulary(label, pattern);
  // A host-specific expansion ("Git" to "Git & GitLab") can
  // misrepresent a project subfolder. Keep only the search hints there.
  if (direct?.specializes && folder.depth > 1 && !collection.test(parent.trim()))
    return { ...direct, label: folder.name };
  if (direct) return direct;
  // Only remove a redundant parent word after a confirmed product match.
  if (collection.test(parent)) {
    const parts = label.split(/[ _-]+/u);
    if (parts.length > 1 && parts.at(-1)?.toLowerCase() === parent.toLowerCase()) {
      return vocabulary(parts.slice(0, -1).join(" "), pattern);
    }
  }
  return undefined;
}

// "API" is both a technical subject and an abbreviation in unrelated
// domains. Require a technical match in the bookmark evidence as well.
export function apiReference(name: string, pattern: Pattern): boolean {
  return (
    /^(?:rest[ -]?)?apis?(?:[ -]?(?:docs|reference))?$/i.test(name.trim()) &&
    (pattern.category?.label === "Development" ||
      pattern.terms.some(
        (t) =>
          /^(?:api|apis|rest|openapi|graphql|swagger|http)$/i.test(t.label) &&
          t.count * 3 >= pattern.pages * 2,
      ))
  );
}

export function versionedName(name: string, pattern: Pattern) {
  const topic = pattern.topic?.label;
  if (!topic) return undefined;
  const match = /^(.+?)[ _-]*(v?\d{1,2}(?:\.\d{1,2})?)$/i.exec(name.trim());
  return match?.[1]?.toLowerCase() === topic.toLowerCase() ? topic + " " + match[2] : undefined;
}

interface NamingInput {
  folder: ManagerFolder;
  branch: boolean;
  pattern: Pattern | undefined;
  product: Vocabulary | undefined;
  destination: string | undefined;
  language: string;
}
export function proposedName({
  folder,
  branch,
  pattern,
  product,
  destination,
  language,
}: NamingInput): { name: string; requiresMove?: true } | undefined {
  const current = folder.name;
  if (isPlaceholder(folder)) {
    // Direct bookmarks cannot describe the children of a generic folder.
    if (branch || !pattern) return undefined;
    const subject = pattern.personal ?? pattern.topic ?? pattern.word ?? pattern.category;
    if (!subject) return undefined;
    return {
      name:
        subject === pattern.word ? normalizeName(subject.label, "case", language) : subject.label,
    };
  }
  if (!folder.totalCount) return undefined;
  if (product) return { name: product.label };
  const version = pattern && versionedName(current, pattern);
  if (version) return { name: version };
  const topic = pattern?.topic?.label;
  if (topic) {
    if (current.trim().toLowerCase() === topic.toLowerCase()) return { name: topic };
    // Keep compound product names and single-word qualifiers intact.
    // A shortened label is only meaningful under its matching parent.
    if (
      !branch &&
      destination?.toLowerCase() === topic.toLowerCase() &&
      current.toLowerCase().startsWith(topic.toLowerCase() + " ")
    ) {
      const suffix = current.slice(topic.length).trim();
      if (
        /^[\p{L}\p{N}]+(?:[ -][\p{L}\p{N}]+)+$/u.test(suffix) &&
        !/^(?:native|and|or|for|with|vs|plus)\b/i.test(suffix)
      )
        return { name: suffix, requiresMove: true };
    }
  }
  if (current.includes("_") || current !== current.trim() || /\s{2}/u.test(current)) {
    return { name: normalizeName(current, "case", language) };
  }
  return undefined;
}
