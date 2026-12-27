import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { normalizeFolderName } from "../../shared/bookmarks";
import type { Collection } from "./cleanup-groups";
import type { Candidate } from "./single-context";
import { parentTopic, destinationLabel, type Clue } from "./single-topics";

export interface SubjectGroup {
  kind: "single";
  reason: "cluster" | "subject" | "broader";
  related?: string[];
  source: string;
  companions: string[];
  name: string;
  clues: Clue[];
}

// Only a fixed, on-device subject can become a name. Two independent
// sites are required, even when several subdomains vote for that subject.
export function groupSubjects(
  candidates: readonly Candidate[],
  folders: readonly ManagerFolder[],
  families: readonly Collection[],
) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const key = (parent: string, label: string) =>
    JSON.stringify([parent, normalizeFolderName(destinationLabel(label))]);
  const occupied = new Set(folders.map((f) => key(f.parentId, f.name)));
  for (const row of families) occupied.add(key(byId.get(row.source)!.parentId, row.name));
  const used = new Set<string>();
  const proposals: SubjectGroup[] = [];
  for (const broader of [false, true]) {
    const groups = new Map<string, { name: string; members: Candidate[] }>();
    for (const candidate of candidates) {
      const {
        profile: { folder: f },
        topic,
      } = candidate;
      if (!topic || (!topic.verified && !topic.clues.includes("title") && topic.clues.length < 2))
        continue;
      if (used.has(f.id)) continue;
      const name = broader ? parentTopic(topic.name) : topic.name;
      if (!name) continue;
      const path = key(f.parentId, name);
      if (
        occupied.has(path) ||
        normalizeFolderName(destinationLabel(byId.get(f.parentId)?.name ?? "")) ===
          normalizeFolderName(name)
      )
        continue;
      const id = JSON.stringify([path, f.syncing]);
      const group = groups.get(id) ?? { name, members: [] as Candidate[] };
      group.members.push(candidate);
      groups.set(id, group);
    }
    for (const { name, members } of groups.values()) {
      if (new Set(members.map((m) => m.page.domain.split(".").slice(-2).join("."))).size < 2)
        continue;
      const related = [...new Set(members.map((m) => m.topic!.name))];
      if (broader && related.length < 2) continue;
      const clues = new Set<Clue>();
      const ids = members.map((m) => m.profile.folder.id);
      for (const { topic } of members) for (const field of topic!.clues) clues.add(field);
      occupied.add(key(members[0]!.profile.folder.parentId, name));
      for (const id of ids) used.add(id);
      proposals.push({
        ...(broader ? { related } : {}),
        kind: "single",
        reason: broader
          ? "broader"
          : clues.size === 1 && clues.has("title")
            ? "subject"
            : "cluster",
        source: ids[0]!,
        companions: ids.slice(1),
        name,
        clues: [...clues],
      });
    }
  }
  return proposals;
}
