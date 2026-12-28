import { conflictingSubjects } from "./semantic-anchors";
import type { Candidate } from "./single-context";
import type { TopicReview } from "./semantic-review";
import type { Channel } from "./single-topics";

// These are collection names, not aliases for ranking destinations. An
// individual page cannot move into a broader folder on this evidence.
const collection = new Map<string, string>();
for (const [name, subjects] of Object.entries({
  "Software engineering": ["Software design", "Web security"],
  "Time management": ["Productivity", "Time off", "Time tracking"],
  "Marketing & analytics": ["Email marketing", "Web analytics"],
  "Video & entertainment": ["Video playback", "Entertainment"],
  "APIs & HTTP": ["API", "HTTP", "JSON tools"],
  "Data science & visualization": ["Data Science", "Data visualization"],
  "Developer reference": ["Technical Q&A", "Developer documentation", "Web metadata"],
  "Web development": ["JavaScript", "Web development", "Node.js"],
  "Web deployments": ["Hosted apps", "Staging sites"],
})) {
  for (const subject of subjects) collection.set(subject, name);
}

// Only specific activities can form new collections on semantic evidence
// alone. Common words like "productivity" stay out of this pass.
const activities = new Set([
  "Cloud storage",
  "Team chat",
  "Developer tools",
  "Technical Q&A",
  "Data visualization",
  "Diagramming",
  "Time tracking",
  "Web metadata",
  "HTTP",
  "JSON tools",
  "Code repositories",
  "Front End",
  "Social media",
  "Project management",
  "Online stores",
]);

export function supportedSubject(
  { page, profile, topic }: Candidate,
  hint: TopicReview | undefined,
) {
  if (!hint?.topic || hint.reason === "recurring" || conflictingSubjects(page)) return;
  const parent = collection.get(hint.topic);
  if (!parent && !activities.has(hint.topic)) return;
  // Keywords and nearby folders may support topic review but cannot
  // supply missing evidence for a structural suggestion.
  const clues = hint.clues.filter(
    (c): c is Channel => c === "title" || c === "path" || c === "host",
  );
  if (clues.length !== hint.clues.length) return;

  // A redacted route contributes nothing. Only an exact known service
  // matched independently by both its host and the folder can still qualify.
  const site = page.domain.split(".")[0]!;
  const label = profile.folder.name.trim().toLowerCase();
  const namedSite = label === site;
  // Reuse the classifier's exact service match. Stripping an arbitrary
  // subdomain could otherwise make a tenant or lookalike appear official.
  const brand = page.domain.replace(/^(?:app|web)\./u, "").split(".")[0];
  const namedService =
    topic?.verified &&
    topic.name === hint.topic &&
    (label === brand || (label.length >= 4 && label + "s" === brand));
  if (
    page.redactedPath &&
    !(
      (namedSite || namedService) &&
      hint.reason === "service" &&
      clues.length === 1 &&
      clues[0] === "host" &&
      hint.topic !== "Hosted apps"
    )
  )
    return;
  if (hint.topic === "Hosted apps" || hint.topic === "Staging sites") {
    // Only describe the deployment environment when the user has named
    // their folder after that exact site. Never infer the tenant's subject.
    if (!/^[a-z][a-z0-9-]{2,31}$/u.test(site) || !namedSite || !clues.includes("host")) return;
  } else if (hint.reason !== "service" && !clues.includes("title")) {
    if (
      hint.reason !== "known" ||
      hint.topic !== "Web development" ||
      !namedSite ||
      !clues.includes("host") ||
      !clues.includes("path")
    )
      return;
  }

  return { name: hint.topic, parent, clues, repeatable: activities.has(hint.topic) };
}
