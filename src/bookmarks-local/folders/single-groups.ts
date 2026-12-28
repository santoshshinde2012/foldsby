import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { normalizeFolderName } from "../../shared/bookmarks";
import type { Collection } from "./cleanup-groups";
import { activity, conflictingSubjects } from "./semantic-anchors";
import { supportedSubject } from "./complementary-groups";
import type { TopicReview } from "./semantic-review";
import type { Candidate } from "./single-context";
import { parentTopic, destinationLabel, type Clue } from "./single-topics";

export interface SubjectGroup {
  kind: "single";
  reason: "cluster" | "subject" | "broader" | "shortcuts";
  related?: string[];
  source: string;
  companions: string[];
  name: string;
  clues: Clue[];
}

// Promote only distinctive activities with corroborating sibling sites.
// Broad words like "productivity" stay in topic review.
const shortcuts = "Site shortcuts";
const groupActivities = new Set([
  "Code repositories",
  "Online stores",
  "Virtualization",
  "Web security",
  "Developer tools",
]);

// A root URL and a brand that agrees across title, site and folder
// identify a shortcut. Never treat an arbitrary project or article as one.
// This structural hint may wrap existing folders, never refile their pages.
function groupingSubject({ topic, profile, page }: Candidate): Candidate["topic"] {
  if (topic && !topic.verified) return topic;
  if (conflictingSubjects(page)) return;
  if (topic) return topic;
  const hint = activity(page);
  if (hint && groupActivities.has(hint.topic)) return { name: hint.topic, clues: hint.clues };
  if (hint || !page.homepage) return;
  const brand = page.domain.split(".")[0]!;
  if (
    page.domain.split(".").length !== 2 ||
    !/^[a-z]{4,}$/u.test(brand) ||
    !page.host.has(brand) ||
    profile.folder.name.trim().toLowerCase() !== brand ||
    !page.title.has(brand) ||
    page.title.size > 3
  )
    return;
  return { name: shortcuts, clues: ["title", "host"] };
}

const passes = ["specific", "broader", "supported", "complementary"] as const;

// Keep projections separate from the shared parent, occupancy and site
// checks. A supported topic can never outrank an earlier specific match.
function groupLabel(
  pass: (typeof passes)[number],
  topic: Candidate["topic"],
  supported: ReturnType<typeof supportedSubject>,
) {
  switch (pass) {
    case "supported":
      return supported?.repeatable ? { name: supported.name, topic: supported } : undefined;
    case "complementary":
      return supported?.parent ? { name: supported.parent, topic: supported } : undefined;
    default: {
      if (!topic || (!topic.verified && !topic.clues.includes("title") && topic.clues.length < 2))
        return;
      const name = pass === "broader" ? parentTopic(topic.name) : topic.name;
      return name ? { name, topic } : undefined;
    }
  }
}

// Only a fixed, on-device subject can become a name. Two independent
// sites are required, even when several subdomains vote for that subject.
export function groupSubjects(
  candidates: readonly Candidate[],
  folders: readonly ManagerFolder[],
  families: readonly Collection[],
  topics: ReadonlyMap<string, TopicReview>,
  allowed: (id: string, proposed: string) => boolean,
) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const key = (parent: string, label: string) =>
    JSON.stringify([parent, normalizeFolderName(destinationLabel(label))]);
  const occupied = new Set(folders.map((f) => key(f.parentId, f.name)));
  for (const row of families) occupied.add(key(byId.get(row.source)!.parentId, row.name));
  const used = new Set<string>();
  const proposals: SubjectGroup[] = [];
  const classified = candidates.map((c) => ({
    ...c,
    topic: c.wrapOnly ? undefined : groupingSubject(c),
    supported: supportedSubject(c, topics.get(c.profile.folder.id)),
  }));
  const planned = new Map<string, SubjectGroup>();
  for (const pass of passes) {
    const broader = pass === "broader" || pass === "complementary";
    const groups = new Map<string, { name: string; members: Candidate[] }>();
    for (const candidate of classified) {
      const f = candidate.profile.folder;
      if (used.has(f.id)) continue;
      const parent = byId.get(f.parentId);
      if (
        !parent ||
        parent.unmodifiable ||
        parent.folderType === "managed" ||
        parent.syncing !== f.syncing
      )
        continue;
      const label = groupLabel(pass, candidate.topic, candidate.supported);
      if (!label || !allowed(f.id, label.name)) continue;
      const { name, topic } = label;
      if (pass === "complementary" && occupied.has(key(f.parentId, topic.name))) continue;
      const path = key(f.parentId, name);
      // A confirmed topic can join an already supported collection. An
      // existing native folder or a reserved product family never qualifies.
      const existing =
        pass === "supported" || pass === "complementary" ? planned.get(path) : undefined;
      if (existing && existing.name === name && byId.get(existing.source)!.syncing === f.syncing) {
        existing.companions.push(f.id);
        existing.clues = [...new Set([...existing.clues, ...topic.clues])];
        if (existing.reason === "subject" && existing.clues.length > 1) existing.reason = "cluster";
        if (existing.related && !existing.related.includes(topic.name))
          existing.related.push(topic.name);
        used.add(f.id);
        continue;
      }
      if (
        occupied.has(path) ||
        normalizeFolderName(destinationLabel(parent.name)) === normalizeFolderName(name)
      )
        continue;
      const id = JSON.stringify([path, f.syncing]);
      const group = groups.get(id) ?? { name, members: [] as Candidate[] };
      group.members.push({ ...candidate, topic });
      groups.set(id, group);
    }
    for (const { name, members } of groups.values()) {
      const path = key(members[0]!.profile.folder.parentId, name);
      if (occupied.has(path)) continue;
      if (new Set(members.map((m) => m.page.domain.split(".").slice(-2).join("."))).size < 2)
        continue;
      const related = [...new Set(members.map((m) => m.topic!.name))];
      if (broader && related.length < 2) continue;
      const clues = new Set<Clue>();
      const ids = members.map((m) => m.profile.folder.id);
      for (const { topic } of members) for (const field of topic!.clues) clues.add(field);
      occupied.add(path);
      for (const id of ids) used.add(id);
      const proposal: SubjectGroup = {
        ...(broader ? { related } : {}),
        kind: "single",
        reason:
          name === shortcuts
            ? "shortcuts"
            : broader
              ? "broader"
              : clues.size === 1 && clues.has("title")
                ? "subject"
                : "cluster",
        source: ids[0]!,
        companions: ids.slice(1),
        name,
        clues: [...clues],
      };
      proposals.push(proposal);
      planned.set(path, proposal);
    }
  }
  return proposals;
}
