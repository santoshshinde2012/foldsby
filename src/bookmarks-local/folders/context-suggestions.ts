import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { MAX_CONTEXT_CHARS } from "../../lib/bookmarks/folder-limits";
import { nodeChain, normalizeFolderName } from "../../shared/bookmarks";
import { apiReference, versionedName } from "./naming";
import type { Pattern } from "./patterns";
import type { Vocabulary } from "./vocabulary";

const generic =
  /^(?:apps?|dev|web|work|platform|company|technologies|gmbh|home|marketing|online|entertainment|google|social|reference)$/i;

function candidates(
  folderName: string,
  pattern: Pattern,
  product: Vocabulary | undefined,
  branch: boolean,
): string[] {
  // Inherited terms affect every descendant. On branches only use
  // meanings confirmed by both the existing label and repeated evidence.
  if (product) return [...product.keywords];
  const topic = pattern.topic?.label;
  const version = versionedName(folderName, pattern);
  if (version && topic) {
    const number = version.slice(topic.length + 1).replace(/^v/i, "");
    return [topic, "v" + number, ...nodeChain(topic).slice(1, 2)];
  }
  if (branch) return [];
  if (apiReference(folderName, pattern))
    return ["application programming interfaces", "development"];
  const hints = pattern.terms
    .filter((t) => t.count * 2 >= pattern.pages && !generic.test(t.label))
    .map((t) => t.label);
  // Use title and subject matches ahead of a hostname. Suppress tenant
  // subdomains and opaque identifiers when naming search terms.
  const sites = new Set(pattern.sites.map((s) => s.label));
  const labels = hints.filter((t) => !sites.has(t));
  if (topic) labels.push(...nodeChain(topic).slice(1, 2));
  const category = pattern.category?.label;
  if (category && !generic.test(category)) labels.push(category);
  if (/\bfile[ -]upload(?:er|ing|s)?\b/i.test(folderName) && topic) labels.push("file upload");
  for (const host of hints) {
    if (sites.has(host) && host.split(".").length === 2 && !/\d{4}/.test(host)) labels.push(host);
  }
  return labels;
}

export function suggestionsForContext(
  pattern: Pattern | undefined,
  current: string,
  folder: ManagerFolder,
  product: Vocabulary | undefined,
  branch: boolean,
): string | undefined {
  if (!pattern) return undefined;
  const pool = candidates(folder.name, pattern, product, branch);
  if (pattern.personal && !branch) pool.unshift(pattern.personal.label);
  // Cap before skipping existing terms to make repeated scans idempotent.
  const existing = new Set([folder.name, ...current.split(/[,;،、\n]/u)].map(normalizeFolderName));
  const text =
    " " +
    (current + " " + folder.path)
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\d.]+/gu, " ") +
    " ";
  let next = current;
  for (const term of pool.slice(0, 5)) {
    const key = normalizeFolderName(term);
    if (existing.has(key) || text.includes(" " + term.toLowerCase() + " ")) continue;
    const value = next ? next + ", " + term : term;
    if (value.length > MAX_CONTEXT_CHARS) continue;
    existing.add(key);
    next = value;
  }
  return next === current ? undefined : next;
}
