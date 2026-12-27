import type { ManagerFolder } from "../../lib/bookmarks/manager";
import type { CleanupProfile } from "./cleanup-signals";
import { productFamilies } from "./vocabulary";

// A site alone can represent a project, client or course. Only group
// literal product folders whose distinct pages all belong to that site.
function sites(...domains: string[]) {
  return domains.map((domain) => ({ label: domain.split(".")[0]!, hosts: [domain] }));
}
const families = {
  ...productFamilies,
  cleanup_courses: sites(
    "coursera.org",
    "edx.org",
    "udemy.com",
    "udacity.com",
    "pluralsight.com",
    "khanacademy.org",
    "freecodecamp.org",
    "codecademy.com",
    "datacamp.com",
  ),
  cleanup_cloud: sites(
    "digitalocean.com",
    "heroku.com",
    "linode.com",
    "vercel.com",
    "netlify.com",
    "render.com",
    "fly.io",
    "railway.app",
  ),
  cleanup_css: sites(
    "getbootstrap.com",
    "materializecss.com",
    "tailwindcss.com",
    "bulma.io",
    "fontawesome.com",
    "bootstrapmaster.com",
    "css-tricks.com",
  ),
  cleanup_playgrounds: sites(
    "codepen.io",
    "jsfiddle.net",
    "codesandbox.io",
    "stackblitz.com",
    "jsbin.com",
    "replit.com",
  ),
  cleanup_media: sites(
    "pexels.com",
    "unsplash.com",
    "pixabay.com",
    "shutterstock.com",
    "freepik.com",
  ),
};
type Family = keyof typeof families;
export type CollectionTitle = (family: Family) => string;
export interface Collection {
  reason: "family" | "subject";
  kind: "single" | "merge";
  source: string;
  companions: string[];
  name: string;
}
const key = (s: string) =>
  s
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/gu, "");
const products = new Map<string, { family: Family; hosts: readonly string[] }>();
for (const family of Object.keys(families) as Family[]) {
  for (const product of families[family]) {
    const aliases = "aliases" in product ? (product.aliases ?? []) : [];
    for (const name of [product.label, ...aliases, ...product.hosts])
      products.set(key(name), { family, hosts: product.hosts });
  }
}

interface Group {
  name: string;
  reason: Collection["reason"];
  members: Map<string, ManagerFolder | null>;
}

export function suggestCollections(
  leaves: readonly CleanupProfile[],
  folders: readonly ManagerFolder[],
  title: CollectionTitle,
): Collection[] {
  const location = (parentId: string, name: string) => JSON.stringify([parentId, key(name)]);
  const existing = new Set(folders.map((f) => location(f.parentId, f.name)));
  const names = new Map(folders.map((f) => [f.id, key(f.name)]));
  const groups = new Map<string, Group>();
  function add(
    folder: ManagerFolder,
    name: string,
    identity: string,
    reason: Collection["reason"],
  ) {
    const path = location(folder.parentId, name);
    if (existing.has(path) || names.get(folder.parentId) === key(name)) return;
    const id = JSON.stringify([path, folder.syncing, reason]);
    const group = groups.get(id) ?? {
      name,
      reason,
      members: new Map<string, ManagerFolder | null>(),
    };
    // Two labels for the same product are not independent evidence.
    group.members.set(identity, group.members.has(identity) ? null : folder);
    groups.set(id, group);
  }

  for (const { folder, hosts, titleTopic } of leaves) {
    const match = products.get(key(folder.name));
    if (
      match &&
      hosts.size &&
      [...hosts.keys()].every((host) =>
        match.hosts.some((site) => host === site || host.endsWith("." + site)),
      )
    ) {
      add(folder, title(match.family), match.hosts[0]!, "family");
      continue;
    }
    // Require a site-derived label, a literal topic in the page title,
    // and independent sites. A shared hosting suffix or project name is
    // insufficient. The proposed name comes from the built-in lexicon.
    const host = hosts.keys().next().value;
    if (!titleTopic || !host || folder.count !== 1) continue;
    const parts = host.split(".");
    if (parts.length !== 2 || key(folder.name) !== key(parts[0]!)) continue;
    add(folder, titleTopic, host, "subject");
  }
  const results: Collection[] = [];
  for (const { name, members, reason } of groups.values()) {
    const unique = [...members.values()].filter((f) => f !== null);
    if (unique.length < 2) continue;
    results.push({
      kind: unique.every((f) => f.count === 1) ? "single" : "merge",
      reason,
      source: unique[0]!.id,
      companions: unique.slice(1).map((f) => f.id),
      name,
    });
  }
  return results;
}
