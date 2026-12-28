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
  "Web deployments": ["Hosted apps", "Staging sites"],
})) {
  for (const subject of subjects) collection.set(subject, name);
}

export function complementarySubject({ page, profile }: Candidate, hint: TopicReview | undefined) {
  if (!hint?.topic || hint.reason === "recurring" || conflictingSubjects(page)) return;
  const parent = collection.get(hint.topic);
  if (!parent) return;
  // Keywords and nearby folders may support topic review but cannot
  // supply missing evidence for a structural suggestion.
  const clues = hint.clues.filter(
    (c): c is Channel => c === "title" || c === "path" || c === "host",
  );
  if (clues.length !== hint.clues.length) return;

  // A redacted route contributes nothing. Only an exact known service
  // matched independently by both its host and the folder can still qualify.
  const site = page.domain.split(".")[0]!;
  const namedSite = profile.folder.name.trim().toLowerCase() === site;
  if (
    page.redactedPath &&
    !(
      namedSite &&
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
  } else if (hint.reason !== "service" && !clues.includes("title")) return;

  return { name: hint.topic, parent, clues };
}
