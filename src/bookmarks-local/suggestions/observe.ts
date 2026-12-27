import type { ManagerData } from "../../lib/bookmarks/manager";
import type { FilingRule } from "../../shared/bookmarks";
import { eligibleSaveUrl } from "./eligibility";
import { suggestFolder } from "./rank";
import type { RecentSave } from "./session";

const CHOICE_WINDOW_MS = 120_000;
export interface CreatedLink {
  id: string;
  title: string;
  parentId?: string | undefined;
  url?: string | undefined;
  dateAdded?: number | undefined;
  unmodifiable?: string | undefined;
}

export function fromCreation(item: CreatedLink, now: number): RecentSave | null {
  if (
    !item.parentId ||
    !item.url ||
    item.unmodifiable ||
    !item.dateAdded ||
    Math.abs(now - item.dateAdded) > CHOICE_WINDOW_MS ||
    item.title.length > 4096 ||
    !eligibleSaveUrl(item.url)
  )
    return null;
  return {
    id: item.id,
    parentId: item.parentId,
    url: item.url,
    title: item.title,
    dateAdded: item.dateAdded,
    ancestors: [],
    proposal: null,
  };
}

// Chrome may dispatch onMoved while the first getTree is in flight. Preserve
// the original parent for that event, even if the tree is already newer.
export function propose(
  saved: RecentSave,
  data: ManagerData,
  rules: readonly FilingRule[],
): RecentSave | null {
  const current = data.bookmarks.find((b) => b.id === saved.id);
  const source = data.folders.find((f) => f.id === saved.parentId);
  if (
    !current ||
    current.url !== saved.url ||
    current.dateAdded !== saved.dateAdded ||
    !source ||
    source.unmodifiable ||
    current.title.length > 4096
  )
    return null;
  const suggestion =
    current.parentId === saved.parentId ? suggestFolder(current, data, rules) : null;
  // A parent rename or recursive deletion can invalidate either displayed
  // path without firing a change on the bookmark or its immediate folder.
  const byId = new Map(data.folders.map((folder) => [folder.id, folder]));
  const ancestors = new Set<string>();
  for (let folder of [source, suggestion?.destination]) {
    while (folder && !ancestors.has(folder.id)) {
      ancestors.add(folder.id);
      folder = byId.get(folder.parentId);
    }
  }
  return {
    ...saved,
    ancestors: [...ancestors],
    title: current.title,
    proposal: suggestion && {
      id: suggestion.destination.id,
      path: suggestion.destination.path,
      name: suggestion.destination.name,
      reason: suggestion.reason,
      evidence: suggestion.evidence,
    },
  };
}

export function correction(saved: RecentSave, data: ManagerData, parentId: string, now: number) {
  if (now < saved.dateAdded || now - saved.dateAdded > CHOICE_WINDOW_MS) return null;
  const current = data.bookmarks.find((item) => item.id === saved.id);
  const folder = data.folders.find((item) => item.id === parentId);
  const prior = data.folders.find((item) => item.id === saved.parentId);
  if (
    !current ||
    current.parentId !== parentId ||
    current.dateAdded !== saved.dateAdded ||
    current.url !== saved.url ||
    !prior ||
    !folder ||
    prior.id === folder.id
  )
    return null;
  return {
    bookmark: { ...current, parentId: prior.id, folderPath: prior.path, folderName: prior.name },
    folder,
  };
}
