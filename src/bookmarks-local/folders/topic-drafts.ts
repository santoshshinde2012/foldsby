import { TopicCatalogSchema, topicKey, type Topic } from "../../lib/bookmarks/topic-catalog";

export function draftFor(topic?: Topic) {
  return {
    name: topic?.name ?? "",
    aliases: topic?.aliases.join(", ") ?? "",
    parent: topic?.parent ?? "",
    keepName: true,
  };
}

type Draft = ReturnType<typeof draftFor>;

function aliasesOf(draft: Draft) {
  return draft.aliases
    .split(/[,，、،]/u)
    .map((text) => text.trim())
    .filter(Boolean);
}

export function canKeepName(current: Topic, draft: Draft) {
  const key = topicKey(current.name);
  return topicKey(draft.name) !== key && !aliasesOf(draft).some((alias) => topicKey(alias) === key);
}

// Repoint direct children in the same write. A bookmark's own tags and
// folder context are out of scope for a vocabulary edit.
function withParent(topic: Topic, parent?: string): Topic {
  return parent ? { ...topic, parent } : { name: topic.name, aliases: topic.aliases };
}

export function planTopic(topics: readonly Topic[], current: Topic | undefined, draft: Draft) {
  const aliases = aliasesOf(draft);
  if (current && draft.keepName && canKeepName(current, draft)) aliases.push(current.name);
  const next = withParent({ name: draft.name, aliases }, draft.parent);
  const candidate = current
    ? topics.map((topic) => {
        if (topic.name === current.name) return next;
        return topic.parent === current.name ? withParent(topic, next.name) : topic;
      })
    : [...topics, next];
  const result = TopicCatalogSchema.safeParse(candidate);
  if (!result.success) return null;
  const selected = result.data.find((topic) => topicKey(topic.name) === topicKey(next.name));
  return selected ? { topics: result.data, selected } : null;
}

export function removeTopic(topics: readonly Topic[], current: Topic) {
  return topics
    .filter((topic) => topic.name !== current.name)
    .map((topic) => (topic.parent === current.name ? withParent(topic, current.parent) : topic));
}

interface TopicRow {
  topic: Topic;
  path: string;
  canParent: boolean;
}

// The validated catalog can contain forward references. Visit each branch
// under its actual parent and exclude the whole edited branch from the picker.
export function topicRows(topics: readonly Topic[], current?: Topic) {
  const rows: TopicRow[] = [];
  const children = new Map<string | undefined, Topic[]>();
  for (const topic of topics) {
    const group = children.get(topic.parent) ?? [];
    group.push(topic);
    children.set(topic.parent, group);
  }
  function visit(parent: TopicRow | undefined) {
    for (const topic of children.get(parent?.topic.name) ?? []) {
      const path = parent ? parent.path + " / " + topic.name : topic.name;
      const canParent = (parent?.canParent ?? true) && current?.name !== topic.name;
      const row = { topic, path, canParent };
      rows.push(row);
      visit(row);
    }
  }
  visit(undefined);
  return rows;
}
