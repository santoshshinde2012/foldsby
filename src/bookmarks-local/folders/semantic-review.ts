import { TOPIC_LEXICON, tokenize } from "../../shared/bookmarks";
import type { CleanupLibrary, CleanupProfile } from "./cleanup-signals";
import { canReviewSingle } from "./single-context";
import type { SingleSignals } from "./single-signals";
import { subjectOf, type Clue } from "./single-topics";
import { compareConcepts, conceptLabel, type TopicMatch } from "./concept-space";
import { activity, teachingPath } from "./semantic-anchors";
import { buildNeighbors } from "./semantic-neighbors";

// A topic describes the page. This type deliberately has no target ID,
// proposed folder name or editable field.
export type TopicReview = { kind: "semantic"; source: string } & (
  TopicMatch | { topic?: never; reason: "wait"; clues: [] }
);
const subjectWords = new Set(
  TOPIC_LEXICON.flatMap((t) => tokenize(t.topic)).filter((t) => t.length > 2),
);
function direct(page: SingleSignals): TopicMatch | undefined {
  const subject = subjectOf(page);
  if (!subject) return;
  if (subject.verified) return { topic: subject.name, reason: "service", clues: subject.clues };
  // A slug can identify a project or a person. Look for documentation on
  // a subject-specific site or an explicit lesson in a standalone path.
  if (subject.clues.length === 1 && subject.clues.includes("host") && teachingPath(page))
    return { topic: subject.name, reason: "known", clues: ["host", "path"] };
  const lesson = page.path.has("learn") || page.path.has("tutorial");
  if (
    !subject.clues.includes("title") &&
    subject.clues.length < 2 &&
    !(lesson && subject.clues.includes("path"))
  )
    return;
  return { topic: subject.name, reason: "known", clues: subject.clues };
}
function classify(
  p: CleanupProfile,
  anchors: Map<string, Clue>,
  near: Pick<TopicMatch, "topic" | "clues"> | undefined,
): TopicMatch | undefined {
  const page = p.page!;
  const known = direct(page);
  if (known) return known;
  // Don't reinterpret a tie between named technologies as a confident
  // category merely because the technologies share a parent concept.
  if ([...page.title].filter((word) => subjectWords.has(word)).length >= 2) return;
  const match = activity(page) ?? compareConcepts(page, anchors);
  if (match && near && match.topic !== near.topic) return;
  if (near) return { ...near, reason: "recurring" };
  return match;
}

export async function reviewTopics(
  data: CleanupLibrary,
  profiles: readonly CleanupProfile[],
  eligible: readonly CleanupProfile[],
  checkpoint?: () => Promise<void>,
): Promise<TopicReview[]> {
  if (!eligible.length) return [];
  const near = await buildNeighbors(profiles, data.contexts, conceptLabel, checkpoint);
  const parents = new Map(data.folders.map((f) => [f.id, f]));
  const suggestions: TopicReview[] = [],
    uncertain: TopicReview[] = [];
  for (const [i, p] of eligible.entries()) {
    if (checkpoint && i % 64 === 0) await checkpoint();
    if (!canReviewSingle(p) || !p.page || p.folder.count !== 1 || data.contexts.has(p.folder.id))
      continue;
    const anchors = new Map<string, Clue>();
    const parent = parents.get(p.folder.parentId);
    const own = conceptLabel(p.folder.name);
    if (own) anchors.set(own, "folder");
    if (parent && parent.depth > 0 && parent.syncing === p.folder.syncing && !parent.unmodifiable) {
      const label = conceptLabel(parent.name);
      if (label) anchors.set(label, "folder");
      for (const alias of data.contexts.get(parent.id)?.split(/[,，،、;\n]/u) ?? []) {
        const term = conceptLabel(alias);
        if (term) anchors.set(term, "keyword");
      }
    }
    const result = classify(p, anchors, near(p));
    const source = p.folder.id;
    if (result) suggestions.push({ kind: "semantic", source, ...result });
    else uncertain.push({ kind: "semantic", source, reason: "wait", clues: [] });
  }
  return [...suggestions, ...uncertain];
}
