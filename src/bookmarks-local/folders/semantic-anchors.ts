import { tokenize } from "../../shared/bookmarks";
import type { SingleSignals } from "./single-signals";
import type { TopicMatch } from "./concept-space";
import { channels, type Channel } from "./single-topics";

// Some common words (e.g. "drive") acquire a specific meaning only in
// combination. Require a title clue and corroboration in the indicated
// field. A path or a tenant label cannot supply the whole match.
interface Anchor {
  topic: string;
  focus: Set<string>;
  fields: readonly Channel[];
  context: Set<string>;
}
function anchor(
  topic: string,
  title: string,
  context: string,
  fields: readonly Channel[] = channels,
): Anchor {
  return { topic, focus: new Set(tokenize(title)), fields, context: new Set(tokenize(context)) };
}
const same = ["title"] as const;
const repeated = ["path", "host"] as const;
const rules = [
  anchor("Time tracking", "time", "tracker tracking timesheet", same),
  anchor("Cloud storage", "drive", "google icloud proton", same),
  anchor(
    "Code repositories",
    "gitlab github bitbucket",
    "workflow flow repository repo project fork pull merge pipeline",
    same,
  ),
  anchor(
    "Developer tools",
    "cli plugin extension linter compiler debugger",
    "developer developers docs documentation sdk codelab",
  ),
  anchor("Social media", "social", "twitter facebook instagram linkedin mastodon bluesky"),
  anchor(
    "Virtualization",
    "vagrant virtualbox vmware openstack",
    "vagrant virtualbox vmware openstack",
    repeated,
  ),
  anchor("HTTP", "http https", "http https", repeated),
  anchor("HTTP", "headers request response status", "http https"),
  anchor("Security", "csrf xss vulnerability", "owasp csp security prevention protection attack"),
  anchor("Web metadata", "graph opengraph", "ogp opengraph metatags", repeated),
  anchor("Online stores", "store marketplace shop", "amazon ebay etsy ecommerce shopify", same),
];
const repos = new Map([
  ["github.com", "github"],
  ["gitlab.com", "gitlab"],
  ["bitbucket.org", "bitbucket"],
]);
const chatRoute = new Set(tokenize("archives messages channels threads client"));
const learning = new Set(tokenize("tutorial docs documentation learn guide"));

export function activity(page: SingleSignals): TopicMatch | undefined {
  if (page.domain === "play.google.com" && page.path.has("apps"))
    return { topic: "Mobile", reason: "service", clues: ["host", "path"] };
  const brand = repos.get(page.domain);
  if (brand && page.title.has(brand) && page.title.size === 1)
    return { topic: "Code repositories", reason: "service", clues: ["title", "host"] };
  if (/^[a-z0-9-]+\.slack\.com$/u.test(page.domain) && [...page.path].some((w) => chatRoute.has(w)))
    return { topic: "Team chat", reason: "service", clues: ["host", "path"] };
  let match: TopicMatch | undefined;
  for (const rule of rules) {
    if (![...rule.focus].some((w) => page.title.has(w))) continue;
    const field = rule.fields.find((f) => [...rule.context].some((w) => page[f].has(w)));
    if (!field) continue;
    if (match && match.topic !== rule.topic) return;
    match = {
      topic: rule.topic,
      reason: "related",
      clues: field === "title" ? ["title"] : ["title", field],
    };
  }
  return match;
}

export function teachingPath(page: SingleSignals) {
  return [...page.path].some((word) => learning.has(word));
}
