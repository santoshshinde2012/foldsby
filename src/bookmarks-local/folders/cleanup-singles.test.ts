import { expect, it } from "vitest";
import type { CleanupProfile } from "./cleanup-signals";
import { suggestSingles } from "./cleanup-singles";

interface Seed {
  pages?: number;
  parent?: string;
  host?: string;
  topic?: string;
  category?: string;
  terms?: string[];
  syncing?: boolean;
}
function profile(
  id: string,
  name: string,
  {
    pages = 1,
    parent = "library",
    host = id + ".test",
    topic,
    category,
    terms = [],
    syncing = false,
  }: Seed = {},
): CleanupProfile {
  return {
    folder: {
      id,
      parentId: parent,
      name,
      path: parent + " / " + name,
      depth: 2,
      count: pages,
      totalCount: pages,
      syncing,
    },
    urls: new Set(
      Array.from({ length: pages }, (_, index) => "https://" + host + "/" + id + "/" + index),
    ),
    hosts: new Map([[host, pages]]),
    topics: new Map(topic ? [[topic, pages]] : []),
    categories: new Map(category ? [[category, pages]] : []),
    terms: new Map(terms.map((word) => [word, pages])),
  };
}

const figma = profile("single", "Figma", { host: "figma.com", category: "Design" });
const design = profile("tools", "Design Tools", {
  host: "figma.com",
  pages: 2,
  category: "Design",
});
const react = profile("one", "React docs", { topic: "React" });
const collection = profile("react", "React", { topic: "React", pages: 3 });

it("uses two other pages from a focused design site in a matching sibling collection", () => {
  const before = structuredClone([figma, design]);
  expect(suggestSingles([figma], [figma, design])).toEqual([
    { source: figma, target: design, reason: "site" },
  ]);
  expect([figma, design]).toEqual(before);
});

it("recognizes a product abbreviation by its specific site", () => {
  const source = profile("one", "XD", { host: "xd.adobe.com" });
  const target = profile("two", "Design tools", { host: "xd.adobe.com", pages: 3 });
  expect(suggestSingles([source], [target])).toEqual([{ source, target, reason: "site" }]);
});

it("can reorganize by a specific subject across unrelated sites, including a sibling with child folders", () => {
  const target = { ...collection, folder: { ...collection.folder, totalCount: 10 } };
  expect(suggestSingles([react], [target])).toEqual([{ source: react, target, reason: "topic" }]);
});

it("accepts recurring title evidence corroborated by the target name outside the topic catalog", () => {
  const source = profile("small", "Links", { terms: ["京都", "鉄道"] });
  const target = profile("trains", "京都 鉄道", { pages: 2, terms: ["京都", "鉄道"] });
  expect(suggestSingles([source], [target])).toEqual([{ source, target, reason: "topic" }]);
});

it("allows a direct parent with a repeated label or a subject matching the saved page", () => {
  const parent = profile("library", "React", { pages: 0 });
  const repeated = profile("dup", " REACT ");
  for (const source of [repeated, react]) {
    expect(suggestSingles([source], [parent])).toEqual([
      { source, target: parent, reason: "parent" },
    ]);
  }
  const unrelated = profile("neutral", "Work", { parent: "library" });
  expect(suggestSingles([unrelated], [parent])).toEqual([]);
});

it("does not elevate an item on shared hosting or a broad category alone", () => {
  for (const host of [
    "github.com",
    "docs.google.com",
    "medium.com",
    "youtube.com",
    "reddit.com",
    "stackoverflow.com",
  ]) {
    const source = profile("leaf", "Links", { host, category: "Development" });
    const target = profile("dev", "Development", { host, category: "Development", pages: 3 });
    expect(suggestSingles([source], [target])).toEqual([]);
  }
});

it("keeps intentional project names and versions even when tools and topics coincide", () => {
  const matches = { host: "react.dev", topic: "React" };
  for (const [a, b] of [
    ["Client A", "Client B"],
    ["React 17", "React 18"],
    ["Moonlight", "React"],
    ["React", "Project Mercury"],
  ] as const) {
    expect(
      suggestSingles(
        [profile("leaf", a, matches)],
        [profile("other", b, { ...matches, pages: 2 })],
      ),
    ).toEqual([]);
  }
});

it("requires a single source, two distinct sibling pages and no duplicate destination URL", () => {
  const first = [...design.urls][0]!;
  expect(suggestSingles([design], [figma])).toEqual([]);
  expect(suggestSingles([figma], [{ ...design, urls: new Set([first]) }])).toEqual([]);
  expect(suggestSingles([figma], [{ ...design, urls: new Set([first, ...figma.urls]) }])).toEqual(
    [],
  );
  expect(suggestSingles([{ ...figma, folder: { ...figma.folder, count: 2 } }], [design])).toEqual(
    [],
  );
  const second = { ...figma, folder: { ...figma.folder, id: "second" } };
  expect(suggestSingles([figma, second], [design])).toEqual([]);
});

it("abstains on a tie in either order and ignores unrelated scopes before ranking", () => {
  const twin = profile("other", "React links", { pages: 3, topic: "React" });
  for (const targets of [
    [collection, twin],
    [twin, collection],
  ])
    expect(suggestSingles([react], targets)).toEqual([]);
  const remote = profile("other", "React links", { pages: 3, topic: "React", syncing: true });
  const cousin = profile("elsewhere", "React links", {
    parent: "different",
    pages: 3,
    topic: "React",
  });
  expect(suggestSingles([react], [remote, cousin])).toEqual([]);
  expect(suggestSingles([react], [remote, cousin, collection])).toEqual([
    { source: react, target: collection, reason: "topic" },
  ]);
  expect(suggestSingles([react], [profile("library", "React", { syncing: true })])).toEqual([]);
});

it("ignores one incidental occurrence and refuses broad ambiguous pools of destinations", () => {
  const weak = {
    ...collection,
    topics: new Map([["React", 1]]),
    folder: { ...collection.folder, name: "Resources" },
  };
  expect(suggestSingles([react], [weak])).toEqual([]);
  const pool = Array.from({ length: 500 }, (_, i) =>
    profile("group" + i, "React", { pages: 2, topic: "React" }),
  );
  expect(suggestSingles([react], pool)).toEqual([]);
});

it("does not let secondary hints break a tie hidden by an oversized index bucket", () => {
  const source = profile("a", "React", { topic: "React", terms: ["rendering"] });
  const group = Array.from({ length: 60 }, (_, i) =>
    profile("group" + i, "React", { pages: 2, topic: "React", terms: i ? [] : ["rendering"] }),
  );
  expect(suggestSingles([source], group)).toEqual([]);
});

it("does not treat a shared publishing site's brand in each title as an independent clue", () => {
  const details = { host: "youtube.com", terms: ["youtube"] };
  const source = profile("a", "Links", details);
  const target = profile("b", "YouTube", { ...details, pages: 2 });
  expect(suggestSingles([source], [target])).toEqual([]);
});

it("declines conflicting subjects even on a focused site", () => {
  const source = profile("a", "Links", { host: "lessons.test", topic: "Angular" });
  const target = profile("b", "Examples", { host: "lessons.test", topic: "React", pages: 2 });
  expect(suggestSingles([source], [target])).toEqual([]);
});

it("uses corroborated product keywords to link a focused tool to a design folder", () => {
  const source = profile("one", "XD", { host: "xd.adobe.com" });
  const target = profile("two", "Design", { host: "xd.adobe.com", pages: 2 });
  expect(suggestSingles([source], [target])).toEqual([{ source, target, reason: "site" }]);
});
