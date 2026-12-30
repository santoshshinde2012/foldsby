import type { ManagerBookmark } from "../lib/bookmarks/search";
import { pathParts, webAddress } from "../lib/bookmarks/topic-path";
import { compareConcepts, conceptLabel } from "./folders/concept-space";
import { activity, conflictingSubjects, environmentHint } from "./folders/semantic-anchors";
import { singleSignals } from "./folders/single-signals";
import { subjectOf } from "./folders/single-topics";
import { resourceHints } from "./resource-hints";

// A shop-like word alone is ambiguous. Require an exact, two-part title
// corroborated by the site's own root label, never a path or tenant name.
function storefront(domain: string, title: string): boolean {
  if (title.length > 64) return false;
  const [label, suffix, ...rest] = domain.split(".");
  if (
    !label ||
    !suffix ||
    !(
      rest.length === 0 ||
      (rest.length === 1 && /^(?:co|com)$/u.test(suffix) && rest[0]?.length === 2)
    )
  )
    return false;
  const text = title.trim().toLowerCase();
  return (
    /^(?:(?:shop|store)[ -][a-z]{3,}|[a-z]{3,}[ -](?:shop|store))$/u.test(text) &&
    text.replace(/[ -]/u, "") === label.replace(/-/gu, "")
  );
}

const officePaths = new Map([
  ["spreadsheets", "Spreadsheets"],
  ["presentation", "Presentations"],
  ["document", "Documents"],
  ["forms", "Forms"],
]);

/** Fallback for pages where no direct personal topic or clear subject won.
 * Return only vocabulary constants. Never use a host, path, folder or title
 * verbatim as a keyword. A page type is not a claim about its contents. */
export function searchHints(bm: ManagerBookmark): string[] | undefined {
  const address = webAddress(bm.url);
  if (!address) return resourceHints(bm);
  const page = singleSignals(bm);
  if (!page || conflictingSubjects(page)) return;
  const { domain, title } = page;
  if (domain === "docs.google.com") {
    const role = officePaths.get(pathParts(address.pathname)?.[1] ?? "");
    if (role) return [role, "Office tools"];
  }
  if (domain === "news.google.com") return ["News", "Google News"];
  if (domain === "google.com" && address.pathname === "/") return ["Web search", "Search engines"];
  if (domain === "drive.google.com") return ["Google Drive", "Cloud storage"];
  if (domain === "mail.google.com") return ["Email", "Gmail"];
  if (domain === "askubuntu.com") return ["Linux", "Technical questions"];
  if (
    /^(?:staging|preprod)\./u.test(domain) ||
    (title.has("staging") &&
      (/^(?:staging|preprod)$/iu.test(bm.folderName) ||
        /\bstaging\b/iu.test(domain) ||
        /\s[–—|-]\s*staging$/iu.test(bm.title)))
  )
    return ["Staging sites", "Test environments"];
  if (title.has("html") && (title.has("editor") || title.has("previewer")))
    return ["HTML editors", "Web development"];
  if (page.homepage && title.has("launching") && title.has("soon"))
    return ["Coming soon", "Site homepages"];
  const subject = subjectOf(page);
  if (subject?.verified) return [subject.name];
  const role = activity(page) ?? environmentHint(page);
  if (role && role.topic !== "Code repositories") return [role.topic];
  if (/^(?:demo|demos)\./u.test(domain) || (!page.redactedPath && page.path.has("demo")))
    return ["Demos"];
  if (
    /^(?:customers?|clients?)$/iu.test(bm.folderName.trim()) &&
    (page.path.has("customer") ||
      page.path.has("client") ||
      /^(?:customers?|clients?)\./u.test(domain))
  )
    return ["Client portals", "Client work"];
  const anchor = conceptLabel(bm.folderName);
  const semantic = compareConcepts(page, anchor ? new Map([[anchor, "folder"]]) : new Map());
  if (semantic && (semantic.reason === "service" || semantic.clues.includes("title")))
    return [semantic.topic];
  if (page.homepage && storefront(domain, bm.title))
    return ["Online stores", "Shopping", "Storefront"];
  // Avoid labeling a random hosted page as a project or company. Only claim
  // a homepage when a site label is independently corroborated by its title.
  if (
    page.homepage &&
    ([...page.host].some((word) => word.length > 3 && title.has(word)) ||
      bm.title.toLowerCase().startsWith(domain + " "))
  )
    return ["Site homepages"];
  return;
}
