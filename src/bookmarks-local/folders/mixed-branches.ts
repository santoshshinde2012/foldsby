import { canonicalBookmarkUrl } from "../../lib/bookmarks/dupes";
import { topicKey, type Topic } from "../../lib/bookmarks/topic-catalog";
import { normalizeFolderName } from "../../shared/bookmarks";
import { vocabularyTopics } from "../topic-vocabulary";
import type { Collection } from "./cleanup-groups";
import type { CleanupLibrary, CleanupProfile } from "./cleanup-signals";
import { isMixedCandidate, nativeTopics, topicLineage } from "./mixed-subjects";
import { destinationLabel } from "./single-topics";

// Only an exact subject or alias may travel under a new parent. A qualified
// project name such as "React migration" is deliberately outside the catalog.
const labels = new Map<string, Topic>();
for (const topic of vocabularyTopics)
  for (const name of [topic.name, ...topic.aliases]) labels.set(topicKey(name), topic);
const families = new Set([
  "Frontend",
  "Backend",
  "Web development",
  "Mobile",
  "Software design",
  "Developer tools",
  "Version control",
  "Code editors",
  "DevOps",
  "Databases",
  "Data analysis",
  "Machine Learning",
  "Interface design",
  "Project management",
]);
function slot(parent: string, label: string) {
  const canonical = labels.get(topicKey(label))?.name ?? label;
  return JSON.stringify([parent, normalizeFolderName(destinationLabel(canonical))]);
}

type Candidate = {
  profile: CleanupProfile;
  topic: Topic;
  support: Set<string>;
  sites: Set<string>;
  contested?: true;
};

async function collectSupport(
  data: CleanupLibrary,
  candidates: ReadonlyMap<string, Candidate>,
  checkpoint?: () => Promise<void>,
) {
  // A tracking copy saved under different labels cannot independently
  // confirm both of them. Never let traversal order decide which label wins.
  const shared = new Set<string>();
  const seen = new Set<string>();
  const pageKey = (f: CleanupProfile, url: string) => JSON.stringify([f.folder.parentId, url]);
  for (const { profile } of candidates.values())
    for (const url of profile.urls) {
      const k = pageKey(profile, url);
      if (seen.has(k)) shared.add(k);
      seen.add(k);
    }
  // The shared extractor removes tags, notes and inherited labels. Multiple
  // title or site matches for a canonical URL still supply only one vote.
  const pages = data.bookmarks.filter((b) => candidates.has(b.parentId));
  for (let i = 0; i < pages.length; i += 512) {
    await checkpoint?.();
    for (const page of nativeTopics(pages.slice(i, i + 512))) {
      const c = candidates.get(page.parentId)!;
      if (!page.namingTopicNames?.length) continue;
      const url = canonicalBookmarkUrl(page.url);
      if (
        shared.has(pageKey(c.profile, url)) ||
        !page.namingTopicNames.some((name) => topicLineage(name).includes(c.topic.name))
      ) {
        c.contested = true;
        continue;
      }
      c.support.add(url);
      c.sites.add(page.host.split(".").slice(-2).join("."));
    }
  }
}

function supported({ profile, topic, support, sites, contested }: Candidate) {
  if (support.size < Math.min(2, profile.folder.count)) return false;
  if (support.size * 2 >= profile.urls.size) return true;
  // Two independent sources may support a literal topic despite several
  // unclassified pages. A competing signal or an alias disables this rule.
  return (
    !contested &&
    sites.size >= 2 &&
    support.size * 5 >= profile.urls.size * 2 &&
    topicKey(profile.folder.name) === topicKey(topic.name)
  );
}

// Unlike a merge, all original child folders, names and contents survive.
// Only propose a parent in a broad branch containing other subjects.
export async function mixedBranches(
  data: CleanupLibrary,
  leaves: readonly CleanupProfile[],
  reserved: readonly Collection[],
  allowed: (id: string, proposed: string) => boolean,
  checkpoint?: () => Promise<void>,
): Promise<Collection[]> {
  const byId = new Map(data.folders.map((f) => [f.id, f]));
  const occupied = new Set(data.folders.map((f) => slot(f.parentId, f.name)));
  const used = new Set<string>();
  for (const group of reserved) {
    occupied.add(slot(byId.get(group.source)!.parentId, group.name));
    for (const id of [group.source, ...group.companions]) used.add(id);
  }
  const counts = new Map<string, number>();
  for (const { folder: f } of leaves) {
    if (f.count && !used.has(f.id)) counts.set(f.parentId, (counts.get(f.parentId) ?? 0) + 1);
  }
  const candidates = new Map<string, Candidate>();
  for (const profile of leaves) {
    const f = profile.folder;
    if (!f.count || used.has(f.id) || (counts.get(f.parentId) ?? 0) < 4) continue;
    const parent = byId.get(f.parentId);
    const topic = labels.get(topicKey(f.name));
    if (
      !parent ||
      !isMixedCandidate(parent) ||
      !topic?.parent ||
      !families.has(topic.parent) ||
      !allowed(f.id, topic.parent) ||
      occupied.has(slot(f.parentId, topic.parent))
    )
      continue;
    candidates.set(f.id, { profile, topic, support: new Set(), sites: new Set() });
  }
  if (!candidates.size) return [];
  await collectSupport(data, candidates, checkpoint);
  const buckets = new Map<string, Map<string, Candidate | null>>();
  for (const c of candidates.values()) {
    if (!supported(c)) continue;
    const key = slot(c.profile.folder.parentId, c.topic.parent!);
    const bucket = buckets.get(key) ?? new Map<string, Candidate | null>();
    bucket.set(c.topic.name, bucket.has(c.topic.name) ? null : c);
    buckets.set(key, bucket);
  }
  const result: Collection[] = [];
  for (const bucket of buckets.values()) {
    const members = [...bucket.values()].filter((c) => c !== null);
    const first = members[0];
    if (
      !first ||
      members.length < 2 ||
      members.length === counts.get(first.profile.folder.parentId)
    )
      continue;
    if (new Set(members.flatMap((c) => [...c.sites])).size < 2) continue;
    const ids = members.map((c) => c.profile.folder.id);
    result.push({
      kind: members.every((c) => c.profile.folder.count === 1) ? "single" : "merge",
      reason: "family",
      name: first.topic.parent!,
      source: ids[0]!,
      companions: ids.slice(1),
    });
  }
  return result;
}
