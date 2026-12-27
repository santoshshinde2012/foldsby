import { expect, it } from "vitest";
import { suggestMerges } from "./cleanup-merges";
import type { CleanupProfile } from "./cleanup-signals";

function folder(
  id: string,
  name: string,
  pages: string[],
  topic?: string,
  host = "example.org",
): CleanupProfile {
  const count = pages.length;
  return {
    folder: {
      id,
      name,
      parentId: "bar",
      depth: 1,
      path: "Bar / " + name,
      count,
      totalCount: count,
      syncing: false,
    },
    urls: new Set(pages.map((page) => "https://" + host + "/" + page)),
    hosts: new Map([[host, count]]),
    topics: new Map(topic ? [[topic, count]] : []),
    categories: new Map(),
    terms: new Map(),
  };
}

it.each([
  ["Docs", "Documentation"],
  ["Design tools", "Design-tool"],
  [" Front_END ", "Frontend"],
  ["React.JS", "REACT JS"],
  ["Node.js", "NodeJS"],
  ["Docs & References", "Documentation and Reference"],
  ["API Docs & References", "API documentation / reference"],
  ["Ｐｙｔｈｏｎ", "Python"],
  ["旅行-資料", "旅行 資料"],
])("groups close sibling labels %s and %s, favoring more distinct saves", (left, right) => {
  const source = folder("a", left, ["a"]);
  const target = folder("b", right, ["b", "c"]);
  expect(suggestMerges([source, target])).toEqual([{ source, target, reason: "names" }]);
  expect(suggestMerges([target, source])).toEqual(suggestMerges([source, target]));
});

it("recognizes identical canonical page sets even when order and names differ", () => {
  const first = folder("a", "Books", ["a", "b"]);
  const second = folder("b", "Reading list", ["b", "a"]);
  const matches = suggestMerges([first, second]);
  expect(matches).toHaveLength(1);
  expect(matches[0]?.reason).toBe("pages");
  expect(suggestMerges([second, first])).toEqual(matches);
  expect(
    suggestMerges([folder("x", "Saved", ["a"]), folder("y", "Reading", ["a"])])[0]?.reason,
  ).toBe("pages");
});

it("requires strong coverage and compatible subjects for partial page overlaps", () => {
  const target = folder("a", "Python docs", ["a", "b", "c"]);
  const source = folder("b", "Python resources", ["a", "b"]);
  expect(suggestMerges([target, source])).toEqual([{ source, target, reason: "pages" }]);
  expect(suggestMerges([target, folder("b", "Python resources", ["a", "z"])])).toEqual([]);
  expect(suggestMerges([target, folder("b", "Django", ["a", "b"])])).toEqual([]);
});

it("accepts related labels backed by repeated topic and a relevant site or recurring title word", () => {
  const source = folder("a", "React guides", ["a", "b"], "React", "react.dev");
  const target = folder("b", "React resources", ["c", "d", "e"], "React", "react.dev");
  expect(suggestMerges([source, target])).toEqual([{ source, target, reason: "overlap" }]);
  const terms = new Map([["concurrency", 2]]);
  const other = {
    ...folder("c", "React tutorials", ["x", "y", "z"], "React", "github.com"),
    terms,
  };
  const related = { ...source, terms };
  expect(suggestMerges([related, other])).toEqual([
    { source: related, target: other, reason: "overlap" },
  ]);
});

it("does not treat hosting, a single topic, or a broad category alone as similarity", () => {
  const a = folder("a", "React links", ["a", "b"], "React", "github.com");
  const b = folder("b", "React guides", ["x", "y"], "React", "github.com");
  expect(suggestMerges([a, b])).toEqual([]);
  const platformTerms = new Map([["github", 2]]);
  expect(
    suggestMerges([
      { ...a, terms: platformTerms },
      { ...b, terms: platformTerms },
    ]),
  ).toEqual([]);
  expect(suggestMerges([a, folder("b", "React docs", ["x", "y"], "React", "react.dev")])).toEqual(
    [],
  );
  const categories = new Map([["Development", 2]]);
  expect(
    suggestMerges([
      { ...a, topics: new Map(), categories },
      { ...b, topics: new Map(), categories },
    ]),
  ).toEqual([]);
  expect(
    suggestMerges([
      folder("a", "React guides", ["a"], "React", "react.dev"),
      folder("b", "React docs", ["b"], "React", "react.dev"),
    ]),
  ).toEqual([]);
});

it.each([
  ["Angular 2", "Angular 3"],
  ["React v1.2", "React v12"],
  ["Project A", "Project B"],
  ["Client Alpha", "Client Beta"],
  ["C++", "C#"],
  ["C", "C++"],
])("keeps distinct identifiers %s and %s even when a page repeats", (a, b) => {
  expect(suggestMerges([folder("a", a, ["one"]), folder("b", b, ["one"])])).toEqual([]);
});

it("ignores unrelated or placeholder folders and incompatible topic evidence", () => {
  const docs = folder("a", "Docs", ["a", "b"], "React");
  const other = folder("b", "Documentation", ["c", "d"], "Vue");
  expect(suggestMerges([docs, other])).toEqual([]);
  expect(
    suggestMerges([folder("a", "New folder", ["a"]), folder("b", "New folder", ["b"])]),
  ).toEqual([]);
  expect(
    suggestMerges([
      folder("a", "React Native", ["a", "b"], "React", "react.dev"),
      folder("b", "React docs", ["x", "y"], "React", "react.dev"),
    ]),
  ).toEqual([]);
});

it("never crosses a parent or sync scope", () => {
  const source = folder("a", "Docs", ["a"]);
  const other = folder("b", "Docs", ["a"]);
  for (const properties of [{ parentId: "other" }, { syncing: true }]) {
    expect(
      suggestMerges([source, { ...other, folder: { ...other.folder, ...properties } }]),
    ).toEqual([]);
  }
});

it("suppresses ambiguous choices, swaps and chains", () => {
  const a = folder("a", "Docs", ["a", "b", "c"]);
  const b = folder("b", "Docs", ["d", "e"]);
  const c = folder("c", "Documentation", ["z"]);
  expect(suggestMerges([c, b, a])).toEqual([
    { source: b, target: a, reason: "names" },
    { source: c, target: a, reason: "names" },
  ]);
  const d = folder("d", "Docs", ["i", "j", "k"]);
  expect(suggestMerges([c, d, a]).some((match) => match.source === c)).toBe(false);
  const third = folder("e", "Books", ["d", "e"]);
  const matches = suggestMerges([third, b, a]);
  const sources = new Set(matches.map(({ source }) => source.folder.id));
  expect(matches.every(({ target }) => !sources.has(target.folder.id))).toBe(true);
});

it("does not manufacture a winner among three equally strong peers", () => {
  const peers = ["a", "b", "c"].map((id) => folder(id, "Docs", [id]));
  expect(suggestMerges(peers)).toEqual([]);
  expect(suggestMerges(peers.reverse())).toEqual([]);
});

it("skips crowded groups without hiding a unique match in another branch", () => {
  const crowd = Array.from({ length: 5000 }, (_, i) => folder("crowd" + i, "Recipes", ["shared"]));
  const source = folder("a", "Tools", ["a"]);
  const target = folder("b", "Tool", ["b", "c"]);
  expect(suggestMerges([...crowd, source, target])).toEqual([{ source, target, reason: "names" }]);
});
it("does not break a crowded name tie by following a shared URL", () => {
  const rows = Array.from({ length: 25 }, (_, i) =>
    folder(String(i), "Fossils", [i === 1 ? "0" : String(i)]),
  );
  expect(suggestMerges(rows)).toEqual([]);
});
