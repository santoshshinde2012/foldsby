import { expect, it } from "vitest";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { TOPIC_MAX_COUNT, TopicCatalogSchema, type Topic } from "../lib/bookmarks/topic-catalog";
import { withTopics } from "../lib/bookmarks/topic-index";
import { suggestTopics } from "./auto-topics";

function page(title: string, host = "example.test", folderName = "Library"): ManagerBookmark {
  return {
    title,
    id: host + title,
    host,
    url: "https://" + host + "/guide",
    dateAdded: 0,
    folderName,
    folderPath: "Bar / " + folderName,
    folderNames: ["Bar", folderName],
    parentId: "2",
  };
}
const input = [
  page("Custom hooks", "react.dev"),
  page("Redux tutorial", "redux.js.org"),
  page("ReactJS and Redux", "third.test"),
];
it("builds a pruned topic hierarchy with aliases, counting each bookmark once per ancestor", () => {
  const r = suggestTopics(input, []);
  const topics = r.map((x) => x.topic);
  TopicCatalogSchema.parse(topics);
  expect(r.find((s) => s.topic.name === "React")).toMatchObject({
    topic: { parent: "Frontend", aliases: expect.arrayContaining(["ReactJS"]) },
    count: 3,
  });
  expect(topics.find((t) => t.name === "Redux")?.parent).toBe("React");
  expect(topics.some((t) => t.name === "Docker")).toBe(false);
  expect(suggestTopics([...input].reverse(), [])).toEqual(r);
  expect(suggestTopics(input, topics)).toEqual([]);
  const matched = withTopics(input, topics);
  for (const { topic, count } of r)
    expect(matched.filter((b) => b.topicNames?.includes(topic.name))).toHaveLength(count);
  expect(input[0]).not.toHaveProperty("topicTerms");
});
it("uses existing names and aliases as anchors and never overwrites an alias", () => {
  const cat: Topic[] = [
    { name: "View layer", aliases: ["Frontend"] },
    { name: "My code", aliases: ["ReactJS"] },
  ];
  const before = structuredClone(cat);
  const extras = suggestTopics(input, cat).map((x) => x.topic);
  expect(extras.find((t) => t.name === "React")?.parent).toBe("View layer");
  expect(extras.find((t) => t.name === "React")?.aliases).not.toContain("ReactJS");
  expect(extras.some((t) => t.name === "Frontend")).toBe(false);
  TopicCatalogSchema.parse([...cat, ...extras]);
  expect(cat).toEqual(before);
});
it("uses corroborated custom folder labels but never promotes one-off titles, private text or URL paths to topic names", () => {
  const pages = [
    page("Botany field journal", "a.test", "Botany"),
    page("Botany atlas", "b.test", "Botany"),
    page("Confidential project codename", "c.test", "Project codename"),
  ];
  const t = suggestTopics(pages, []);
  expect(t.find((s) => s.topic.name === "Botany")?.count).toBe(2);
  expect(t.some((s) => s.topic.name.includes("codename"))).toBe(false);
  expect(suggestTopics([pages[0]!, pages[0]!], [])).toEqual([]);
  expect(
    suggestTopics(
      [
        {
          ...page("Misc"),
          url: "file:///Users/foo/react",
          title: "React",
          pageMeta: "Docker",
          note: "Postgres",
          folderContext: "React",
          suggestedKeywords: ["Linux"],
        },
      ],
      [],
    ),
  ).toEqual([]);
  expect(
    suggestTopics(
      [{ ...page("Misc"), url: "https://example.test/article.html?secret=React#docker" }],
      [],
    ),
  ).toEqual([]);
});
it("respects available slots, keeps ancestors valid and leaves full catalogs alone", () => {
  const saved = Array.from({ length: TOPIC_MAX_COUNT }, (_, i) => ({
    name: "Existing " + i,
    aliases: [],
  }));
  expect(suggestTopics(input, saved)).toEqual([]);
  for (let slots = 1; slots < 7; slots++) {
    const existing = saved.slice(slots);
    const result = suggestTopics(input, existing).map((s) => s.topic);
    expect(result.length).toBeLessThanOrEqual(slots);
    TopicCatalogSchema.parse([...existing, ...result]);
  }
});
it("does not propose topics from an empty snapshot", () =>
  expect(suggestTopics([], [])).toEqual([]));

it("requires extra evidence when a subject is also an everyday word", () => {
  expect(
    suggestTopics([page("People react to the changing budget"), page("An angular shape")], []),
  ).toEqual([]);
  expect(
    suggestTopics([page("React hooks tutorial")], []).some((row) => row.topic.name === "React"),
  ).toBe(true);
});

it("does not let aliases or private fields bootstrap additional automatic suggestions", () => {
  const bookmarks = [
    {
      ...page("Misc"),
      topicTerms: "redis",
      topicNames: ["Redis"],
      note: "Docker",
      folderContext: "GitHub",
      pageMeta: "React",
    },
  ];
  expect(suggestTopics(bookmarks, [])).toEqual([]);
});
