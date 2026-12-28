import { MAX_CONTEXT_CHARS } from "../../lib/bookmarks/folder-limits";
import type { ReviewRow } from "./cleanup";
import type { CleanupLibrary } from "./cleanup-signals";
import { singletonPathAllowed } from "./singleton-path";

// Terms users might search for. Concept-vector features (e.g. "eviction"
// for renting) are possible clues, not synonyms to attach to every page.
const aliases = new Map<string, string>([
  ["API", "application programming interface"],
  ["Cloud storage", "online storage"],
  ["Code repositories", "source control"],
  ["Data Science", "data analysis"],
  ["Data visualization", "charts"],
  ["Design", "visual design"],
  ["Developer tools", "dev tools"],
  ["Diagramming", "diagrams"],
  ["Front End", "frontend"],
  ["HTTP", "hypertext transfer protocol"],
  ["JavaScript", "scripting language"],
  ["JSON tools", "JavaScript object notation"],
  ["Kafka", "Apache Kafka"],
  ["Node.js", "JavaScript runtime"],
  ["Online stores", "ecommerce"],
  ["Photography", "photos"],
  ["Project management", "project planning"],
  ["React", "UI library"],
  ["Recipes", "cooking"],
  ["Renting", "rentals"],
  ["Security", "cybersecurity"],
  ["Social media", "social networks"],
  ["Team chat", "messaging"],
  ["Technical Q&A", "technical questions"],
  ["Time tracking", "timesheets"],
  ["Travel planning", "itineraries"],
  ["Web development", "webdev"],
  ["Web metadata", "meta tags"],
]);

// Consume only the classifier's fixed labels. No URL fragments, tenant
// names, inferred neighbor text or arbitrary title words enter a draft.
// The native cleanup planner never handles keyword approvals.
export function topicKeywords(
  data: Pick<CleanupLibrary, "folders" | "contexts">,
  rows: readonly ReviewRow[],
  learnedNames: readonly string[] = [],
) {
  const folders = new Map(data.folders.map((f) => [f.id, f]));
  const allowed = singletonPathAllowed(folders, data.contexts, learnedNames);
  const drafts = new Map<string, string>();
  for (const row of rows) {
    if (
      row.kind !== "semantic" ||
      !row.topic ||
      row.reason === "recurring" ||
      row.topic === "Hosted apps" ||
      row.topic === "Staging sites"
    )
      continue;
    const folder = folders.get(row.source);
    if (
      !folder ||
      folder.count !== 1 ||
      folder.totalCount !== 1 ||
      !allowed(folder.id, folder.name)
    )
      continue;
    const alias = aliases.get(row.topic);
    const terms = alias ? row.topic + ", " + alias : row.topic;
    if (terms.length <= MAX_CONTEXT_CHARS) drafts.set(folder.id, terms);
  }
  return drafts;
}
