import type { ManagerFolder } from "../../lib/bookmarks/manager";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { anchorFolder, normalizeFolderName } from "../../shared/bookmarks";
import { eligibleDestination, eligibleSaveUrl } from "../suggestions/eligibility";

// One page may expand a label the owner already chose. It cannot invent a
// brand or supply a new parent. The only text we add comes from this table.
const sectors = [
  { label: "Insurance", terms: "insurance, coverage, policies, claims" },
  { label: "Bank", terms: "banking, savings, deposits" },
  { label: "Airlines", terms: "airlines, flights, aviation, travel" },
  { label: "Hotels", terms: "hotels, lodging, accommodation, travel" },
  { label: "University", terms: "university, education, courses, admissions" },
];
const generic = new Set(
  (
    "api app apps bank blog book code data demo dev docs file files folder free git guide help home info jobs learn " +
    "link links mail media misc money news new notes other page pages post read saved shop site sites " +
    "team test tests tools web work inbox queue todo admin cloud online store temp stuff travel " +
    "auto car life motor cover pet cheap best house family health bike term loan cash credit card cards " +
    "phone mobile safe value study state local main client policy prod world global hotel hotels"
  ).split(" "),
);

const landingPage =
  /^https?:\/\/[a-z0-9.-]+(?:\/(?:home|index|online)(?:\.(?:html?|aspx?))?)?\/?$/i;

// Some public landing pages repeat the brand in a single path segment.
// Require agreement with the title for these and ignore the subdomain as
// evidence. Never extract words from arbitrary paths or account pages.
function landingDomain(url: string, brand: string, title: readonly string[]) {
  if (!eligibleSaveUrl(url)) return;
  if (landingPage.test(url))
    return /^(?:www\.)?(?:(?:online|public|home|en|m)\.)?([a-z]+)\.[a-z]{2,24}$/u.exec(
      new URL(url).hostname,
    )?.[1];
  if (!title.includes(brand)) return;
  const match = /^https:\/\/(?:([a-z]+)\.)?([a-z]+)\.[a-z]{2,24}\/([a-z]+)\/?$/iu.exec(url);
  if (!match) return;
  const prefix = match[1]?.toLowerCase();
  if (
    prefix &&
    /^(?:dev|uat|vpn|sso|api|adm|admin|private|account|accounts|login|staging|auth|test)$/u.test(
      prefix,
    )
  )
    return;
  const slug = match[3]!.toLowerCase();
  if (slug !== brand + "online" && slug !== brand + "home") return;
  return match[2]!.toLowerCase();
}

function expansion(name: string, page: ManagerBookmark) {
  if (!/^[A-Z]{3,6}$/u.test(name) || page.unmodifiable) return;
  const brand = name.toLowerCase();
  if (generic.has(brand) || anchorFolder(name)) return;
  if (page.title.length > 120 || !/^[A-Za-z |.\-–—:]+$/u.test(page.title)) return;
  const title: string[] = page.title.toLowerCase().match(/[a-z]+/gu) ?? [];
  const registered = landingDomain(page.url, brand, title);
  const sector = sectors.find(({ label }) => registered === brand + label.toLowerCase());
  if (!sector) return;

  // A narrow positive vocabulary rejects competing brands, personal text
  // and account or login screens, even when they share the right hostname.
  const label = sector.label.toLowerCase();
  const allowed = new Set([
    brand,
    brand + label,
    label,
    "home",
    "page",
    "homepage",
    "online",
    "official",
    "website",
    "welcome",
    "to",
    ...sector.terms.split(", "),
  ]);
  if (title.some((word) => !allowed.has(word))) return;
  if (
    !title.includes("online") &&
    !title.includes(brand + label) &&
    !(title.includes(brand) && title.includes(label))
  )
    return;
  return { name: name + " " + sector.label, context: sector.terms, subject: sector.label };
}

// Check both the current and expanded names against the name-based filing
// ledger. A personal keyword or learned ancestor protects that entire path.
export function brandPathAllowed(
  byId: ReadonlyMap<string, ManagerFolder>,
  contexts: ReadonlyMap<string, string>,
  learnedNames: readonly string[],
) {
  const protectedNames = new Set(learnedNames.map(normalizeFolderName));
  return (id: string, proposed: string) => {
    let node = byId.get(id);
    if (!node || !eligibleDestination(node) || protectedNames.has(normalizeFolderName(proposed)))
      return false;
    while (node.depth > 0) {
      if (
        node.unmodifiable ||
        contexts.has(node.id) ||
        protectedNames.has(normalizeFolderName(node.name))
      )
        return false;
      const parent = byId.get(node.parentId);
      if (!parent || parent.depth + 1 !== node.depth || parent.syncing !== node.syncing)
        return false;
      node = parent;
    }
    return node.parentId === "0" && !node.unmodifiable && node.folderType !== "managed";
  };
}

export async function brandExpansions(
  folders: ReadonlyMap<string, ManagerFolder>,
  pages: readonly ManagerBookmark[],
  contexts: ReadonlyMap<string, string>,
  learnedNames: readonly string[],
  checkpoint?: () => Promise<void>,
) {
  const suggestions = new Map<string, NonNullable<ReturnType<typeof expansion>>>();
  const allowed = brandPathAllowed(folders, contexts, learnedNames);
  for (const [i, page] of pages.entries()) {
    if (checkpoint && i % 256 === 0) await checkpoint();
    const f = folders.get(page.parentId);
    if (!f || f.count !== 1 || f.totalCount !== 1) continue;
    const row = expansion(f.name, page);
    if (row && allowed(f.id, row.name)) suggestions.set(f.id, row);
  }
  if (!suggestions.size) return suggestions;

  const siblings = new Map<string, string>();
  const key = (parentId: string, name: string) =>
    JSON.stringify([parentId, normalizeFolderName(name)]);
  for (const f of folders.values()) {
    const k = key(f.parentId, f.name);
    siblings.set(k, siblings.has(k) ? "" : f.id);
  }
  for (const [id, row] of suggestions) {
    const f = folders.get(id)!;
    if (
      siblings.get(key(f.parentId, f.name)) !== id ||
      siblings.has(key(f.parentId, row.name)) ||
      siblings.has(key(f.parentId, row.subject))
    )
      suggestions.delete(id);
  }
  return suggestions;
}
