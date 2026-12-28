import type { ManagerFolder } from "../../lib/bookmarks/manager";
import type { CollectionScan, ReviewItem } from "./collection-analysis";

interface CleanupEntry {
  row: ReviewItem;
  sources: readonly ManagerFolder[];
  target: string;
  text: string;
}

// Project the same folder paths for filtering, selection and confirmation.
export function cleanupBuckets(
  tree: readonly ManagerFolder[],
  scanResult: Pick<CollectionScan, "items" | "native" | "smart">,
  missingTopic: string,
) {
  const folders = new Map(tree.map((f) => [f.id, f]));
  const { native, smart } = scanResult;
  const items: CleanupEntry[] = scanResult.items.flatMap((row) => {
    const first = folders.get(row.source);
    if (!first) return [];
    const sources = [
      first,
      ...("companions" in row
        ? row.companions.flatMap((id) => {
            const folder = folders.get(id);
            return folder ? [folder] : [];
          })
        : []),
    ];
    const parent = first.parentId ? folders.get(first.parentId) : undefined;
    const target =
      "name" in row
        ? (parent?.path ?? first.path) + " / " + row.name
        : "target" in row
          ? (folders.get(row.target)?.path ?? "")
          : "";
    const text = [
      ...sources.map((f) => f.path),
      target,
      row.kind === "semantic" ? (row.keyword ?? row.topic ?? missingTopic) : "",
    ]
      .join(" ")
      .toLocaleLowerCase();
    return [{ row, sources, target, text }];
  });
  const parents = new Set(tree.map((f) => f.parentId));
  const used = new Set(
    items
      .filter((item) => item.row.kind !== "semantic")
      .flatMap((item) => item.sources.map((f) => f.id)),
  );
  for (const { members } of native) for (const { id } of members) used.add(id);
  const unchanged = tree.filter(
    (f) => f.depth > 0 && f.count === 1 && !parents.has(f.id) && !used.has(f.id),
  ).length;
  return {
    unchanged,
    folders,
    native,
    smart,
    semantic: items.filter((item) => item.row.kind === "semantic"),
    classified: items.filter((item) => item.row.kind === "semantic" && item.row.topic).length,
    merge: items.filter((r) => r.row.kind === "merge"),
    single: items.filter((r) => r.row.kind === "single"),
    empty: items.filter((r) => r.row.kind === "empty"),
  };
}

export function cleanupSelection(
  group: readonly CleanupEntry[],
  filter: string,
  limit: number,
  selected: ReadonlySet<string>,
) {
  const query = filter.trim().toLocaleLowerCase();
  const visible = query ? group.filter((item) => item.text.includes(query)) : group;
  const shown = visible.slice(0, limit);
  // Approval is scoped to the actual page of results. Hidden rows never
  // enter the plan, even during a refresh with a previously selected ID.
  const selectable = shown.filter(({ row }) => row.kind !== "semantic" || row.keyword);
  const picked = selectable.filter(({ row }) => selected.has(row.source));
  // A topic can produce only a local keyword draft, never a cleanup operation.
  const keywords = new Map<string, string>();
  for (const { row } of picked) {
    if (row.kind === "semantic" && row.keyword) keywords.set(row.source, row.keyword);
  }
  const chosen = picked.filter(({ row }) => row.kind !== "semantic");
  const bookmarks = chosen.reduce(
    (total, item) => total + item.sources.reduce((sum, f) => sum + f.totalCount, 0),
    0,
  );
  const removed = chosen.filter((item) => !("name" in item.row)).length;
  return { query, visible, shown, selectable, picked, keywords, chosen, bookmarks, removed };
}
