import { TOPIC_LEXICON, TOPIC_GROUPS, nodeChain, tokenize } from "../../shared/bookmarks";
import type { SingleSignals } from "./single-signals";

export const channels = ["title", "path", "host"] as const;
export type Channel = (typeof channels)[number];
export type Clue = Channel | "folder" | "keyword" | "library";

// Additional concepts name collections, never arbitrary words extracted from a URL.
// A conjunction (e.g. "mean stack") has to occur in the same field.
const extensions = [
  ["MEAN Stack", "mean stack", "mean js", "meanjs", "meanio"],
  ["MERN Stack", "mern", "mern stack"],
  ["Node.js", "node js"],
  ["Next.js", "next js"],
  ["Angular", "angularjs", "angular2"],
  ["API", "api", "apis", "openapi", "postman", "swagger", "graphql api"],
  ["Bootstrap", "bootstrap", "getbootstrap"],
  ["Icons", "icon", "icons", "svg", "fontawesome", "iconography"],
  ["Email", "email", "webmail", "mail", "gmail", "outlook"],
  ["Social media", "social media", "facebook", "twitter", "linkedin", "instagram", "mastodon"],
  [
    "UI components",
    "tooltip demo",
    "tooltip component",
    "carousel component",
    "dropdown component",
  ],
  ["Web templates", "html5 template", "website template", "css template"],
  ["Web development", "web development", "web developer", "front end", "webpack", "frontend"],
  ["Photography", "photography", "photo", "photos", "photographer"],
  ["Travel", "travel", "itinerary", "flight", "flights", "hotel", "hotels", "tourism"],
  ["Android", "android"],
  ["Video", "video player", "streaming video", "video software"],
  ["Reference", "developer documentation", "api documentation"],
  ["MEAN Stack", "meanstack"],
  ["Social media", "social networking", "social network"],
  ["WordPress", "wordpress"],
  ["Music", "music", "spotify", "soundcloud", "playlist"],
  ["Recipes", "recipes", "recipe", "cooking"],
  ["Security", "cybersecurity", "security", "owasp"],
  ["Testing", "unit testing", "end to end testing", "playwright", "vitest", "pytest"],
  ["Education", "course", "courses", "coursera", "udemy", "edx", "pluralsight"],
  ["Reference", "documentation", "cheatsheet", "reference", "docs", "handbook"],
  ["Tutorials", "tutorial", "tutorials"],
] as const;
const exclude = new Set(
  [
    "next",
    "node",
    "express",
    "go",
    "compose",
    "spring",
    "rust",
    "swift",
    "helm",
    "prompt",
    "pip",
    "cargo",
    "portfolio",
    "regression",
    "lambda",
    "github",
    "gitlab",
    "notion",
    "obsidian",
    "flask",
    "apollo",
    "stock",
    "rails",
    "ruby",
  ].flatMap(tokenize),
);
const terms = new Map<string, { subject: string; requires: string[] }[]>();
function insert(subject: string, phrase: string) {
  const [token, ...requires] = tokenize(phrase);
  if (!token) return;
  const list = terms.get(token) ?? [];
  if (!list.some((item) => item.subject === subject && item.requires.join() === requires.join()))
    list.push({ subject, requires });
  terms.set(token, list);
}
for (const { topic, keywords } of TOPIC_LEXICON)
  for (const word of keywords)
    if (!tokenize(word).some((key) => exclude.has(key))) insert(topic, word);
for (const [label, ...aliases] of extensions) for (const alias of aliases) insert(label, alias);
// Dedicated services can be recognized without opening a page. Avoid
// using general platforms (e.g. GitHub) as proxies for a page's topic.
const services = new Map<string, string>();
for (const [label, hosts] of Object.entries({
  "Project management":
    "trello.com asana.com linear.app pivotaltracker.com clickup.com monday.com basecamp.com",
  "Cloud storage": "drive.google.com dropbox.com onedrive.live.com box.com wetransfer.com",
  "Database tools":
    "sequelize.org sequelizejs.com mongoosejs.com prisma.io typeorm.io knexjs.org dbeaver.io pgadmin.org",
  "JavaScript tools":
    "webpack.js.org vite.dev gulpjs.com rollupjs.org babeljs.io eslint.org prettier.io esbuild.github.io",
  "Language tools":
    "grammarly.com gingersoftware.com dictionary.com thesaurus.com deepl.com languagetool.org merriam-webster.com",
  Video:
    "youtube.com youtu.be vimeo.com netflix.com hulu.com dailymotion.com primevideo.com twitch.tv",
  Email:
    "mail.google.com mail.yahoo.com outlook.com outlook.live.com outlook.office.com proton.me fastmail.com",
  "Social media":
    "x.com buffer.com hootsuite.com facebook.com instagram.com twitter.com linkedin.com",
  "Team chat":
    "slack.com teams.microsoft.com discord.com meet.google.com chat.google.com hangouts.google.com zoom.us",
  Shopping: "amazon.com amazon.in ebay.com etsy.com walmart.com flipkart.com aliexpress.com",
  "Technical Q&A": "superuser.com serverfault.com askubuntu.com stackoverflow.com",
  "Web standards": "html.spec.whatwg.org spec.whatwg.org w3.org drafts.csswg.org",
  "Code repositories": "raw.githubusercontent.com",
  "Issue tracking": "issues.apache.org bugs.chromium.org bugzilla.mozilla.org",
  "Email marketing": "fly.customer.io customer.io mailchimp.com campaignmonitor.com",
  "Product feedback": "incoming.hotjar.com feedback.canny.io",
  "Online stores": "partners.shopify.com shopify.com woocommerce.com bigcommerce.com magento.com",
  "Data visualization": "chartjs.org d3js.org highcharts.com tableau.com plotly.com recharts.org",
  "Developer documentation":
    "devdocs.io developer.mozilla.org w3schools.com docs.python.org learn.microsoft.com",
  API: "postman.com getpostman.com swagger.io jsonplaceholder.typicode.com restapitutorial.com",
  "JSON tools":
    "jsonlint.com jsonviewer.stack.hu jsonformatter.org jsoneditoronline.org jsonviewer.com",
})) {
  for (const host of hosts.split(" ")) services.set(host, label);
}
// A tenant or repository subdomain can be a project identifier. Only
// canonical domains and known application prefixes denote a service.
function serviceTopic(domain: string) {
  return services.get(domain) ?? services.get(domain.replace(/^(?:app|web)\./u, ""));
}
const format = new Set(["Reference", "Tutorials", "Education", "Testing"]);
const specific = new Set(TOPIC_LEXICON.map((row) => row.topic));
const collectionAliases = new Map<string, string>();
for (const [topic, names] of Object.entries({
  Reference: [
    "docs",
    "documentation",
    "docs references",
    "docs reference",
    "documentation references",
    "references",
    "manuals",
  ],
  API: ["apis", "api docs", "api reference"],
  JavaScript: ["js", "javascript resources"],
  Tutorials: ["tutorial", "tutorials", "how to guides"],
  Email: ["mail", "email"],
  Icons: ["icons", "icon sets"],
})) {
  for (const name of names) collectionAliases.set(name, topic);
}
// Reuse the filing hierarchy. Only an exact folder-level synonym is
// an alias. Loose matches like "Client Ops" are not topic anchors.
const ambiguousLabels = new Set(["platform", "ops", "ui", "money", "visual", "mobile dev"]);
for (const group of TOPIC_GROUPS)
  for (const alias of group.aliases)
    if (!ambiguousLabels.has(alias)) collectionAliases.set(alias, group.name);
export function parentTopic(subject: string) {
  if (subject === "Issue tracking" || subject === "Product feedback") return "Product development";
  if (subject === "Android") return "Mobile";
  if (["Bootstrap", "UI components", "Web templates", "Web standards"].includes(subject))
    return "Front End";
  return nodeChain(subject)
    .slice(1)
    .find((ancestor) => TOPIC_GROUPS.some((group) => group.name === ancestor));
}
export function destinationLabel(name: string) {
  const label = name
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\s&_/-]+/gu, " ");
  return collectionAliases.get(label) ?? name;
}
export interface Subject {
  name: string;
  verified?: true;
  clues: Channel[];
}

// Only a clear winner can name a group. A specific subject (e.g. Docker)
// is more informative than the format (e.g. a tutorial).
export function subjectOf(page: SingleSignals): Subject | undefined {
  const product = serviceTopic(page.domain);

  const candidates = new Map<string, { score: number; clues: Channel[] }>();
  for (const field of channels) {
    const words = page[field];
    const support = new Map<string, { best: number; tokens: Set<string> }>();
    for (const token of words) {
      for (const { subject, requires } of terms.get(token) ?? []) {
        if (!requires.every((word) => words.has(word))) continue;
        if (subject === "Git" && field === "host") continue;
        if (
          subject === "Email" &&
          field === "host" &&
          token === "mail" &&
          !page.title.has("email") &&
          !page.title.has("mail")
        )
          continue;
        const weight = requires.length ? 6 : field === "title" ? 3 : 2;
        const match = support.get(subject) ?? { best: 0, tokens: new Set<string>() };
        match.best = Math.max(match.best, weight);
        match.tokens.add(token);
        support.set(subject, match);
      }
    }
    for (const [name, { best: weight, tokens }] of support) {
      const candidate = candidates.get(name) ?? { score: 0, clues: [] as Channel[] };
      candidate.score += weight + Math.min(2, tokens.size - 1);
      candidate.clues.push(field);
      candidates.set(name, candidate);
    }
  }
  const reference = candidates.get("Reference");
  if (
    reference?.clues.includes("title") &&
    page.host.has("help") &&
    !reference.clues.includes("host")
  ) {
    reference.clues.push("host");
    reference.score++;
  }
  let best: Subject | undefined;
  let high = 0;
  for (const [name, { score, clues }] of candidates) {
    const rank = score * 2 + (format.has(name) ? 0 : 40) + (specific.has(name) ? 1 : 0);
    if (rank > high) {
      high = rank;
      best = { name, clues };
    } else if (rank === high) best = undefined;
  }
  if (product && (!best || !best.clues.includes("title") || format.has(best.name)))
    return { name: product, clues: ["host"], verified: true };
  if (!high && page.title.has("html") && page.title.has("template"))
    return { name: "Web templates", clues: ["title"] };
  return best;
}

const noise = new Set(
  tokenize(
    "home help url https http login guide tutorial reference document docs blog website page welcome new link bookmark latest free download example online introduction using this from with your how best start more about other saved folder article video news basic complete open public service platform account dashboard code source github gitlab google medium youtube stackoverflow support user website software site developer development stuff project personal work learn learning course content read collection misc unsorted default tool general resources test temp getting easy basic all what that you into one just our full updated way build building create for top simple tool list here",
  ),
);
export function usefulWord(word: string) {
  return !noise.has(word) && (word.length >= 4 || /[^\p{ASCII}]/u.test(word) || terms.has(word));
}
export function matchingChannels(page: SingleSignals, tokens: ReadonlySet<string>) {
  return channels.filter((field) => [...page[field]].some((word) => tokens.has(word)));
}
export function pageWords(page: SingleSignals) {
  return new Set([...page.title, ...page.host, ...page.path].filter(usefulWord));
}
