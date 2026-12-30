import { expect, it } from "vitest";
import { searchBookmarks, type ManagerBookmark } from "../lib/bookmarks/search";
import { withTopics } from "../lib/bookmarks/topic-index";
import { withLinkContext } from "./link-context";

const page: ManagerBookmark = {
  id: "1",
  title: "Handbook",
  url: "https://example.test/guide",
  host: "example.test",
  folderName: "Reading",
  folderPath: "Reading",
  parentId: "7",
  dateAdded: 0,
};

it("makes built-in broader subjects searchable without assigning a personal topic", () => {
  const original = Object.freeze({ ...page, title: "Custom hooks with React" });
  const items = withLinkContext([original]);
  expect(items[0]?.suggestedKeywords).toEqual(["React", "Front End"]);
  expect(items[0]?.topicTerms).toBe("react\nfront end");
  expect(items[0]?.topicNames).toBeUndefined();
  expect(items[0]?.directTopicNames).toBeUndefined();
  expect(searchBookmarks(items, '"front end"')).toHaveLength(1);
  expect(searchBookmarks(items, '"react front"')).toHaveLength(0);
  expect(withLinkContext(items)).toEqual(items);
  expect(original).not.toHaveProperty("topicTerms");
});

it.each([
  [{ url: "https://react.dev/reference" }, ["React", "Front End"]],
  [{ title: "React 19" }, ["React", "Front End"]],
  [{ title: "Vue.js guide" }, ["Vue", "Front End"]],
  [{ title: "Python documentation" }, ["Python"]],
  [{ url: "https://docs.python.org/3/" }, ["Python"]],
  [{ title: "Building a React app with Next.js" }, ["Next.js", "React", "Front End"]],
  [{ title: "Deploying Node.js apps" }, ["Node.js", "Back End"]],
  [{ title: "Machine learning fundamentals" }, ["Machine Learning"]],
  [
    { title: "PostgreSQL installation", url: "https://github.com/docs" },
    ["PostgreSQL", "Databases"],
  ],
  [{ title: "An introduction to PyTorch" }, ["PyTorch", "Machine Learning"]],
])("uses only known labels for reliable evidence in %j", (fields, labels) => {
  expect(withLinkContext([{ ...page, ...fields }])[0]?.suggestedKeywords).toEqual(labels);
});

it.each([
  { title: "Next spring I will go to the lake" },
  { title: "React to Taylor Swift's new album" },
  { title: "How to react to a changing budget" },
  { title: "Secrets in react.internal/users/postgresql" },
  { title: "My portfolio" },
  { title: "Docker vs Kubernetes" },
  { title: "GitHub — project home", url: "https://github.com/docker/docs" },
  { title: "Getting started", url: "https://docker.github.io/guide" },
  { title: "How to use https://example.test/react?topic=postgresql#docker" },
  { title: "private@example.test /internal/postgresql user@docker.com auth=typescript" },
  { title: "example.test/docker/path", url: "https://example.test/?q=postgresql#figma" },
  { title: "PostgreSQL", url: "https://user:secret@example.test/" },
  { title: "PostgreSQL", url: "https://docker.internal/" },
  { title: "PostgreSQL", url: "http://127.0.0.1/" },
  { title: "PostgreSQL", url: "chrome://bookmarks" },
  { title: "PostgreSQL", url: "not a url" },
  { title: "Guide", note: "PostgreSQL", tags: ["linux"], pageMeta: "Docker", folderName: "React" },
])("abstains on private, arbitrary or ambiguous evidence in %j", (fields) => {
  const bookmark = { ...page, ...fields };
  expect(withLinkContext([bookmark])[0]).toBe(bookmark);
});

it("gives direct personal evidence priority and keeps inherited topics searchable", () => {
  const [direct, inherited] = withTopics(
    [
      { ...page, title: "Docker API" },
      { ...page, title: "Docker" },
    ],
    [
      { name: "Services", aliases: ["API"] },
      { name: "Books", aliases: ["Reading"] },
    ],
  );
  const result = withLinkContext([direct!, inherited!]);
  expect(result[0]).toBe(direct);
  expect(result[0]?.suggestedKeywords).toBeUndefined();
  expect(result[1]?.topicNames).toEqual(["Books"]);
  expect(result[1]?.topicTerms).toBe("books\nreading\ndocker\ndevops");
  expect(result[1]?.directTopicNames).toEqual([]);
});

it("keeps a suggestion that has since become a direct personal label", () => {
  const original = withLinkContext([{ ...page, title: "Docker" }]);
  const edited = withTopics(original, [{ name: "Containers", aliases: ["Docker"] }]);
  const [result] = withLinkContext(edited);
  expect(result?.suggestedKeywords).toBeUndefined();
  expect(result?.topicTerms).toBe("containers\ndocker");
});

it("refreshes suggestions without repeating or removing a user's broader topic", () => {
  const [first] = withLinkContext([
    { ...page, title: "Docker", topicNames: ["DevOps"], topicTerms: "devops\noperations" },
  ]);
  expect(first?.topicTerms).toBe("devops\noperations\ndocker");
  const [second] = withLinkContext([{ ...first!, title: "PyTorch" }]);
  expect(second?.suggestedKeywords).toEqual(["PyTorch", "Machine Learning"]);
  expect(second?.topicTerms).toBe("devops\noperations\npytorch\nmachine learning");
});

it("finds software design titles using their aliases before a catalog has been saved", () => {
  const pages = withLinkContext([
    { ...page, title: "System Design · Scaling" },
    { ...page, id: "2", title: "Factory Method design pattern" },
    { ...page, id: "3", title: "System https://other.test/ Design" },
    { ...page, id: "4", title: "Ecosystem design" },
  ]);
  const matches = (query: string) => searchBookmarks(pages, query).map((r) => r.bm.id);
  expect(matches('"system architecture"')).toEqual(["1"]);
  expect(matches('"design patterns"')).toEqual(["2"]);
});
