import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { topicKey, type Topic } from "../../lib/bookmarks/topic-catalog";
import { withTopics } from "../../lib/bookmarks/topic-index";
import type { TopicSuggestion } from "../auto-topics";
import { topicRows } from "./topic-drafts";

export interface TopicPreview {
  bookmarks: readonly ManagerBookmark[];
  catalog: readonly Topic[];
  suggestions: readonly TopicSuggestion[];
}

// Use the full path for filtering. Only suggested ancestors participate in
// selection. A parent in the saved catalog is already present in every plan.
export function reviewRows({ catalog, suggestions }: TopicPreview) {
  const counts = new Map(suggestions.map(({ topic, count }) => [topic.name, count]));
  const paths = new Map<string, string[]>();
  return topicRows([...catalog, ...suggestions.map((s) => s.topic)]).flatMap(({ topic }) => {
    const ancestors = topic.parent ? paths.get(topic.parent)! : [];
    paths.set(topic.name, [...ancestors, topic.name]);
    const count = counts.get(topic.name);
    if (count === undefined) return [];
    return [
      {
        topic,
        count,
        ancestors,
        required: ancestors.filter((n) => counts.has(n)),
        terms: [...ancestors, topic.name, ...topic.aliases].map(topicKey),
      },
    ];
  });
}

type ReviewRow = ReturnType<typeof reviewRows>[number];

export function toggleTopic(
  rows: readonly ReviewRow[],
  selected: ReadonlySet<string>,
  row: ReviewRow,
) {
  const next = new Set(selected);
  const name = row.topic.name;
  if (next.delete(name)) {
    for (const child of rows) if (child.required.includes(name)) next.delete(child.topic.name);
  } else {
    for (const parent of row.required) next.add(parent);
    next.add(name);
  }
  return next;
}

// Re-evaluate the actual subset at confirmation. Summing full-graph counts
// overstates coverage whenever branches overlap or a child was excluded.
export function previewSelection(preview: TopicPreview, selected: ReadonlySet<string>) {
  const additions = preview.suggestions.map((s) => s.topic).filter((t) => selected.has(t.name));
  const catalog = [...preview.catalog, ...additions];
  const matches = new Map<string, ManagerBookmark[]>();
  let covered = 0;
  for (const bookmark of withTopics([...preview.bookmarks], catalog)) {
    if (bookmark.topicNames?.length) covered++;
    for (const name of bookmark.topicNames ?? []) {
      const list = matches.get(name);
      if (list) list.push(bookmark);
      else matches.set(name, [bookmark]);
    }
  }
  return { catalog, additions, covered, matches };
}
