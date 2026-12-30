import { expect, it } from "vitest";
import { searchBookmarks, type ManagerBookmark } from "./search";
import type { Topic } from "./topic-catalog";
import { withTopics } from "./topic-index";

const page: ManagerBookmark = {
  id: "1",
  title: "Handbook",
  folderName: "Read",
  folderPath: "Bar / Read",
  parentId: "14",
  url: "https://example.test/guide",
  host: "example.test",
  dateAdded: 1,
};
const catalog: Topic[] = [
  { name: "Engineering", aliases: ["Design practice"] },
  { name: "Databases", aliases: ["Persistence"], parent: "Engineering" },
  { name: "Graph storage", aliases: ["Neo4j", "Linked records"], parent: "Databases" },
  { name: "Warehousing", aliases: ["Snowflake"], parent: "Databases" },
];

it.each([
  { title: "NEO4J examples" },
  { tags: ["Linked records"] },
  { note: "More on linked  records." },
  { pageMeta: "Neo4j tutorial" },
  { host: "neo4j.test", url: "https://neo4j.test/" },
  { url: "https://example.test/linked-records/intro" },
  { url: "https://example.test/linked%20records" },
])("indexes independent bookmark evidence in %j and follows only broader links", (fields) => {
  const [result] = withTopics([{ ...page, ...fields }], catalog);
  expect(result?.directTopicNames).toEqual(["Graph storage"]);
  expect(result?.topicNames).toEqual(["Graph storage", "Databases", "Engineering"]);
  expect(result?.topicTerms).not.toContain("snowflake");
});

it.each([
  { folderContext: "Shared\nMore, Neo4j" },
  { folderNames: ["Linked records", "Read"] },
  { folderPath: "Bar / Neo4j / Read" },
  { folderName: "Neo4j" },
])("keeps inherited topics out of per-link evidence in %j", (fields) => {
  const [result] = withTopics([{ ...page, ...fields }], catalog);
  expect(result?.topicNames).toContain("Graph storage");
  expect(result?.directTopicNames ?? []).toEqual([]);
  expect(result?.tags).toBeUndefined();
  expect(result?.folderContext).toEqual(fields.folderContext);
});

it("does not infer a descendant or sibling or turn inferred terms into new evidence", () => {
  const [result] = withTopics(
    [{ ...page, title: "Persistence" }],
    [...catalog, { name: "Practice", aliases: ["Clinical"] }],
  );
  expect(result?.topicNames).toEqual(["Databases", "Engineering"]);
  expect(result?.directTopicNames).toEqual(["Databases"]);
});

it("requires a complete phrase in one source with no substrings or boundary leaks", () => {
  const item = {
    ...page,
    title: "Neo4js and preNeo4j linked",
    note: "records",
    tags: ["linked", "records"],
    folderNames: ["linked", "records"],
    folderContext: "linked\nrecords, linked, records",
    pageMeta: "linked and records",
  };
  expect(withTopics([item], catalog)).toEqual([item]);
});

it("never extracts URL credentials, query values, fragments, local paths or bookmarklet code", () => {
  for (const url of [
    "https://Neo4j:Snowflake@example.test/guide?secret=Persistence#Engineering",
    "file:///home/neo4j",
    "javascript:Neo4j()",
    "data:text/plain,Neo4j",
    "malformed://neo4j",
  ]) {
    const item = { ...page, url, title: url };
    expect(withTopics([item], catalog)).toEqual([item]);
  }
});

it("keeps originals untouched and clears stale topics when definitions are removed", () => {
  const tagged = { ...page, tags: ["Neo4j"] };
  const input = [tagged, page];
  expect(withTopics(input, [])).toBe(input);
  const results = withTopics(input, catalog);
  expect(tagged).not.toHaveProperty("topicNames");
  expect(withTopics(results, [])).toEqual(input);
  expect(withTopics(results, [catalog[0]!])).toEqual(input);
});

it("terminates even on malformed cyclic input and deduplicates repeated evidence", () => {
  const [result] = withTopics(
    [{ ...page, title: "Neo4j Neo4j", tags: ["Neo4j"] }],
    [
      { name: "Graph", aliases: ["Neo4j"], parent: "Data" },
      { name: "Data", aliases: [], parent: "Graph" },
    ],
  );
  expect(result?.topicNames).toEqual(["Graph", "Data"]);
});

it("finds broader names and aliases locally, gives literal titles priority and keeps collection filters exact", () => {
  const direct = { ...page, id: "direct", title: "Design practice" };
  const inherited = { ...page, folderContext: "Neo4j", dateAdded: Date.now() };
  const items = withTopics([inherited, direct], catalog);
  const ids = (query: string) => searchBookmarks(items, query).map(({ bm }) => bm.id);
  expect(ids("engineering")).toHaveLength(2);
  expect(ids("design practice")).toEqual(["direct", "1"]);
  expect(ids('"design practice"')).toEqual(["direct", "1"]);
  expect(ids('"graph storage" handbook')).toEqual(["1"]);
  expect(ids("persistence")).toEqual(["1"]);
  expect(ids("snowflake")).toEqual([]);
  expect(ids("warehousing")).toEqual([]);
  expect(ids("collection:Engineering")).toEqual([]);
  expect(ids("collection:Neo4j")).toEqual(["1"]);
  expect(ids("sistence")).toEqual([]);
  expect(searchBookmarks(withTopics(items, []), "engineering")).toHaveLength(0);
});

it("keeps quoted phrases inside their own field, tag, or topic label", () => {
  const [item] = withTopics([{ ...page, tags: ["Linked records", "guide"] }], catalog);
  const hits = (q: string) => searchBookmarks([item!], q);
  expect(hits('"linked records"')).toHaveLength(1);
  expect(hits('"records guide"')).toHaveLength(0);
  expect(hits('"records databases"')).toHaveLength(0);
  expect(hits('"practice design"')).toHaveLength(0);
  expect(hits('"graph storage" "missing"')).toHaveLength(0);
});

it("keeps diacritics, supports composed Unicode, and distinguishes C++ from C#", () => {
  const [result] = withTopics(
    [{ ...page, title: "Cafe\u0301 with C++" }],
    [
      { name: "Café", aliases: ["Coffee beans"] },
      { name: "Cafe", aliases: [] },
      { name: "C#", aliases: [] },
      { name: "C++", aliases: [] },
    ],
  );
  expect(result?.topicNames).toEqual(["Café", "C++"]);
  expect(searchBookmarks([result!], '"coffee beans"')).toHaveLength(1);
});

it("preserves meaningful punctuation in a user's topic aliases", () => {
  const items = withTopics(
    [{ ...page, title: "Graphics", tags: ["Native"] }],
    [
      { name: "Native", aliases: ["C++"] },
      { name: "Managed", aliases: ["C#"] },
    ],
  );
  expect(searchBookmarks(items, "C++")).toHaveLength(1);
  expect(searchBookmarks(items, "C#")).toHaveLength(0);
  expect(searchBookmarks(items, "“C++” graphics")).toHaveLength(1);
  expect(searchBookmarks(items, "“C#” graphics")).toHaveLength(0);
});

it("supports dates as quoted topic names and avoids inferred plurals leaking to partial words", () => {
  const items = withTopics(
    [{ ...page, tags: ["Sprints"] }],
    [{ name: "Sprints", aliases: ["Last week", "Action items"] }],
  );
  expect(searchBookmarks(items, '"last week"')).toHaveLength(1);
  expect(searchBookmarks(items, "action items")).toHaveLength(1);
  expect(searchBookmarks(items, "act")).toHaveLength(0);
});

it("does not join two phrases on either side of a private URL", () => {
  const item = { ...page, note: "Linked https://test.test/?q=Neo4j records" };
  expect(withTopics([item], catalog)).toEqual([item]);
});

it("uses the search tokenizer's local dictionary for languages without spaces", () => {
  const items = withTopics(
    [{ ...page, title: "京都旅行ガイド" }],
    [{ name: "Travel", aliases: ["京都旅行", "東京観光"] }],
  );
  expect(items[0]?.topicNames).toEqual(["Travel"]);
  expect(searchBookmarks(items, "東京観光")).toHaveLength(1);
  expect(searchBookmarks(items, '"東京観光"')).toHaveLength(1);
});

it("respects supplementary Unicode letters at both edges of inferred terms", () => {
  const items = withTopics(
    [{ ...page, tags: ["Artworks"] }],
    [{ name: "Artworks", aliases: ["𐐀painting", "canvas𐐀"] }],
  );
  expect(searchBookmarks(items, "painting")).toEqual([]);
  expect(searchBookmarks(items, "canvas")).toEqual([]);
});

it("limits folder naming evidence to a sanitized title, hostname and explicitly supplied tags", () => {
  const item = {
    ...page,
    title: "Neo4j notes at https://snowflake.test/docs?topic=Databases",
    tags: ["Persistence"],
    url: "https://engineering.test/snowflake",
    host: "engineering.test",
    note: "Snowflake",
    pageMeta: "Warehousing",
    folderContext: "Warehousing",
  };
  const [enriched] = withTopics([item], catalog);
  expect(enriched?.namingTopicNames).toEqual(["Graph storage", "Databases", "Engineering"]);
  expect(enriched?.directTopicNames).toContain("Warehousing");
  expect(withTopics([enriched!], [])).toEqual([item]);
});

it.each([
  { note: "Neo4j" },
  { pageMeta: "Neo4j" },
  { folderContext: "Neo4j" },
  { url: "https://example.org/neo4j" },
  { folderName: "Neo4j" },
])("uses %j only for local recall and never as a folder naming signal", (fields) => {
  const [result] = withTopics([{ ...page, ...fields }], catalog);
  expect(result?.namingTopicNames).toEqual([]);
  expect(result?.topicNames).toContain("Graph storage");
});

it("ignores sensitive title tokens and bare domain suffixes when naming folders", () => {
  const item = {
    ...page,
    title: "neo4j@example.test show?Snowflake access=Databases /internal/Engineering",
    url: "https://workshop.dev/",
  };
  const [result] = withTopics(
    [item],
    [...catalog, { name: "Dev", aliases: [] }, { name: "Workshop.dev", aliases: [] }],
  );
  expect(result?.namingTopicNames).toEqual(["Workshop.dev"]);
  expect(result?.topicNames).not.toContain("Dev");
});

const webTopics: Topic[] = [
  { name: "Markup", aliases: ["HTML"] },
  { name: "JavaScript", aliases: ["JS"] },
  { name: "PHP", aliases: [] },
  { name: "Server runtime", aliases: ["Node.js"] },
  { name: "Documentation", aliases: ["Docs"] },
  { name: "GitHub", aliases: [] },
];

it("ignores filename suffixes without discarding the subject or a dotted alias", () => {
  const fields = [
    { url: "https://example.org/neo4j.html" },
    { url: "https://example.org/Neo4J.PHP" },
    { url: "https://example.org/neo4j.js" },
    { url: "https://example.org/node.js" },
    { title: "Node.js and example.html" },
    { title: "HTML with JS and PHP" },
  ];
  const results = withTopics(
    fields.map((field) => ({ ...page, ...field })),
    [...catalog, ...webTopics],
  );
  expect(results.map((row) => row.directTopicNames)).toEqual([
    ["Graph storage"],
    ["Graph storage"],
    ["Graph storage"],
    ["Server runtime"],
    ["Server runtime"],
    ["Markup", "JavaScript", "PHP"],
  ]);
});

it.each([
  "https://example.test/lo%67in/Neo4j",
  "https://example.test/sso/Neo4j",
  "https://example.test/secret%3DNeo4j",
  "https://example.test/queries/neo4j%3Fprivate%3Dtrue",
  "https://example.test/Neo4j%40company.test",
  "https://example.test/Neo4j%2Fprofile",
  "https://example.test/neo4j%253Fcustomer",
  "https://user:password@neo4j.test/snowflake",
  "http://neo4j.local/snowflake",
  "http://192.168.0.4/neo4j",
  "https://example.test/neo4j-" + "a".repeat(25),
])("ignores private URL evidence in %s while retaining user labels", (url) => {
  const [result] = withTopics([{ ...page, url, tags: ["Persistence"] }], catalog);
  expect(result?.topicNames).toEqual(["Databases", "Engineering"]);
  expect(result?.namingTopicNames).toEqual(["Databases"]);
});

it("respects complete service aliases without inferring a tenant, provider or generic subdomain", () => {
  const entries = [
    "docs.google.com",
    "neo4j.github.io",
    "docs.neo4j.co.uk",
    "docs.neo4j.test",
    "www.github.com",
    "github.com.unrelated.example",
    "not-github.com",
    "docs.blogspot.com",
  ];
  const results = withTopics(
    entries.map((host) => ({ ...page, url: "https://" + host })),
    [
      ...catalog,
      ...webTopics,
      { name: "Workspace", aliases: ["docs.google.com"] },
      { name: "Database examples", aliases: ["neo4j.github.io"] },
      { name: "Corporate", aliases: ["co"] },
    ],
  );
  expect(results.map((row) => row.namingTopicNames ?? [])).toEqual([
    ["Workspace"],
    ["Database examples"],
    ["Graph storage"],
    ["Graph storage"],
    ["GitHub"],
    [],
    [],
    [],
  ]);
});

it("distinguishes complete host aliases from a bare domain echoed as the bookmark title", () => {
  const pages = [
    { ...page, title: "docs.google.com", host: "docs.google.com", url: "https://docs.google.com/" },
    { ...page, title: "Learn", url: "https://learn.react.dev/" },
  ];
  const results = withTopics(pages, [
    ...webTopics,
    { name: "Workspace", aliases: ["docs.google.com"] },
    { name: "Web frameworks", aliases: ["react.dev"] },
  ]);
  expect(results.map((result) => result.namingTopicNames)).toEqual([
    ["Workspace"],
    ["Web frameworks"],
  ]);
});

it("withholds a URL-shaped title even if a private path includes spaces", () => {
  const item = { ...page, title: "file:///Users/Person/Home Neo4j Notes" };
  expect(withTopics([item], catalog)).toEqual([item]);
});

it("prevents titles on restricted resources from influencing automatic topic names but honors explicit tags", () => {
  const item = {
    ...page,
    url: "filesystem:https://example.test/private",
    title: "Neo4j",
    tags: ["Snowflake"],
  };
  const [b] = withTopics([item], catalog);
  expect(b?.directTopicNames).not.toContain("Graph storage");
  expect(b?.directTopicNames).toContain("Warehousing");
});
