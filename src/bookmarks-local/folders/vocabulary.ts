import type { Pattern } from "./patterns";

export interface Vocabulary {
  label: string;
  keywords: readonly string[];
  support: number;
  reference?: boolean;
  specializes?: true;
}

interface Product {
  label: string;
  aliases?: readonly string[];
  hosts: readonly string[];
  // Folder abbreviations such as XD are too ambiguous as title evidence.
  // Default to the canonical spelling, including its joined-up form.
  titles?: readonly string[];
  keywords: readonly string[];
  reference?: true | readonly string[];
}

const design = ["interface design", "prototyping", "UI", "UX"];
const apps: Product[] = [
  { label: "Adobe XD", aliases: ["XD"], hosts: ["xd.adobe.com"], keywords: design },
  { label: "Figma", hosts: ["figma.com"], keywords: design },
  { label: "Sketch", hosts: ["sketch.com"], titles: [], keywords: design },
  { label: "Penpot", hosts: ["penpot.app"], keywords: design },
  { label: "Framer", hosts: ["framer.com"], keywords: design },
  {
    label: "Canva",
    hosts: ["canva.com"],
    keywords: ["graphic design", "templates", "presentations"],
  },
];
const sourceControl = ["source control", "version control", "repositories"];
const platforms: Product[] = [
  { label: "GitHub", hosts: ["github.com"], keywords: sourceControl },
  { label: "GitLab", hosts: ["gitlab.com"], keywords: sourceControl },
  { label: "Bitbucket", hosts: ["bitbucket.org"], keywords: sourceControl },
];
const answers = ["Q&A", "troubleshooting"];
const communities: Product[] = [
  { label: "Stack Overflow", hosts: ["stackoverflow.com"], keywords: [...answers, "programming"] },
  { label: "Ask Ubuntu", hosts: ["askubuntu.com"], keywords: ["Ubuntu", "Linux", ...answers] },
  { label: "Super User", hosts: ["superuser.com"], keywords: [...answers, "computers"] },
  {
    label: "Server Fault",
    hosts: ["serverfault.com"],
    keywords: [...answers, "system administration"],
  },
];
export const productFamilies = { cleanup_answers: communities, cleanup_design: apps };
const technical = [
  ...communities.flatMap((site) => site.hosts),
  ...[
    "unix",
    "dba",
    "security",
    "softwareengineering",
    "codereview",
    "webapps",
    "android",
    "apple",
  ].map((site) => site + ".stackexchange.com"),
];
const api = ["API reference", "documentation"];
const exchange: Product = {
  label: "Stack Exchange",
  hosts: ["stackexchange.com", ...communities.flatMap((site) => site.hosts)],
  keywords: ["Q&A", "community answers"],
  reference: technical,
};
const catalog: Product[] = [
  ...apps,
  { label: "Design Tools", hosts: apps.flatMap((app) => app.hosts), keywords: design },
  {
    label: "GitHub Gists",
    aliases: ["GitHub Gist", "Gists", "Gist"],
    hosts: ["gist.github.com"],
    titles: ["GitHub Gist", "GitHub Gists"],
    keywords: ["code snippets", "GitHub", "code sharing"],
  },
  ...platforms,
  { label: "Git", hosts: ["git-scm.com"], keywords: sourceControl },
  {
    label: "npm trends",
    aliases: ["npmtrend"],
    hosts: ["npmtrends.com"],
    // Only a comparison-tool label can use this clue. A folder called
    // "npm" alone does not identify the tool.
    titles: ["npm trends", "npmtrend", "npm"],
    keywords: ["package comparison", "npm", "JavaScript", "downloads"],
  },
  {
    label: "YouTube",
    aliases: ["YT"],
    hosts: ["youtube.com", "youtu.be"],
    keywords: ["video", "channels", "playlists"],
  },
  {
    label: "MEAN Stack",
    aliases: ["MEAN"],
    hosts: ["mean.io", "meanjs.org"],
    keywords: ["MongoDB", "Express", "Angular", "Node.js", "full stack"],
  },
  {
    label: "MERN Stack",
    aliases: ["MERN"],
    titles: ["MERN", "MERN Stack"],
    hosts: [],
    keywords: ["MongoDB", "Express", "React", "Node.js", "full stack"],
  },
  ...communities.map((site) => ({ ...site, reference: true as const })),
  exchange,
  {
    label: "MDN Web Docs",
    aliases: ["MDN"],
    hosts: ["developer.mozilla.org"],
    titles: ["MDN", "MDN Web Docs"],
    keywords: [...api, "web development"],
    reference: true,
  },
  {
    label: "jQuery API",
    hosts: ["api.jquery.com"],
    keywords: [...api, "JavaScript"],
    reference: true,
  },
  { label: "Flutter API", hosts: ["api.flutter.dev"], keywords: [...api, "Dart"], reference: true },
];

function key(name: string): string {
  const value = name.normalize("NFKC").toLowerCase().trim();
  return value.includes(".") ? value : value.replace(/[\s_-]+/gu, "");
}

const names = new Map<string, Product>();
for (const product of catalog) {
  for (const spelling of [product.label, ...(product.aliases ?? [])])
    names.set(key(spelling), product);
  // Specific sites precede collections, e.g. figma.com means Figma.
  for (const domain of product.hosts) if (!names.has(domain)) names.set(domain, product);
}

// collectPatterns counts each distinct page under just one host. Subdomains
// belong to a site only at a DNS label boundary.
function siteCount(pattern: Pattern, domains: readonly string[]): number {
  let total = 0;
  for (const { label, count } of pattern.sites) {
    if (domains.some((domain) => label === domain || label.endsWith("." + domain))) total += count;
  }
  return total;
}

export function vocabulary(name: string, pattern: Pattern): Vocabulary | undefined {
  const matches = (count: number) => count >= 2 && count * 3 >= pattern.pages * 2;
  const normalized = key(name);
  for (const platform of platforms) {
    const label = "Git & " + platform.label;
    if (normalized !== "git" && normalized !== key(label)) continue;
    const support = siteCount(pattern, platform.hosts);
    if (matches(support)) return { label, keywords: sourceControl, support, specializes: true };
  }
  const product = names.get(normalized);
  if (!product) return;
  const sites = siteCount(pattern, product.hosts);
  const titles = new Set((product.titles ?? [product.label]).map(key));
  // MEAN is ambiguous as a word. A stack label and the recurring
  // acronym together are useful evidence even across different sites.
  if (
    normalized === "meanstack" &&
    pattern.word?.label === "MEAN" &&
    pattern.terms.some((term) => key(term.label) === "stack")
  )
    titles.add("mean");
  // Topics may be inferred from arbitrary domain tokens, even on a
  // lookalike site. Only literal words and phrases can corroborate a name.
  // A title and a site may describe the same pages, so never sum those.
  let support = sites;
  for (const term of [pattern.word, ...pattern.terms]) {
    if (term && term.label !== pattern.topic?.label && titles.has(key(term.label))) {
      support = Math.max(support, term.count);
    }
  }
  if (!matches(support)) return;
  const reference =
    product.reference &&
    matches(product.reference === true ? sites : siteCount(pattern, product.reference));
  return {
    label: product.label,
    keywords: product.keywords,
    support,
    ...(reference ? { reference } : {}),
  };
}
