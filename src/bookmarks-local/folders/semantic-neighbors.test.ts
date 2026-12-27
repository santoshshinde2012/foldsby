import { expect, it, vi } from "vitest";
import type { CleanupProfile } from "./cleanup-signals";
import { buildNeighbors } from "./semantic-neighbors";
import { singleSignals } from "./single-signals";

const labelFor = (name: string) => ["Photography", "Travel"].find((topic) => topic === name);
const recurring = { kingfisher: 2, hide: 2 };
function shelf(id = "shelf", name = "Photography", words = recurring, size = 2): CleanupProfile {
  return {
    folder: {
      id,
      name,
      path: name,
      parentId: "bar",
      depth: 1,
      syncing: false,
      count: size,
      totalCount: size,
    },
    urls: new Set(Array.from({ length: size }, (_, i) => "web://field.test/" + id + "/" + i)),
    hosts: new Map([["field.test", size]]),
    evidence: new Map(Object.entries(words)),
    topics: new Map(),
    categories: new Map(),
    terms: new Map(),
  };
}

function source(title = "Kingfisher hide locations", path = "kingfisher-hide"): CleanupProfile {
  return {
    ...shelf("one", "Nature", { kingfisher: 1, hide: 1 }, 1),
    page: singleSignals({ title, url: "https://trail.test/" + path }),
    urls: new Set(["web://trail.test/" + path]),
    hosts: new Map([["trail.test", 1]]),
  };
}

it("learns a local association from two independent pages and returns only the catalog topic and channels", async () => {
  const profiles = [shelf(), source()];
  const before = structuredClone(profiles);
  const classify = await buildNeighbors(profiles, new Map(), labelFor);
  expect(classify(source())).toEqual({ topic: "Photography", clues: ["title", "path", "library"] });
  expect(classify(source("Kingfisher habitat", "hide"))?.topic).toBe("Photography");
  expect(profiles).toEqual(before);
});

it("accepts only a complete label or individual keyword and rejects inconsistent anchors", async () => {
  const journal = shelf("notes", "Field journal");
  const byKeyword = await buildNeighbors(
    [journal],
    new Map([["notes", "wildlife, Photography, rivers"]]),
    labelFor,
  );
  expect(byKeyword(source())).toEqual({
    topic: "Photography",
    clues: ["title", "path", "library", "keyword"],
  });
  for (const [name, words] of [
    ["Photography trip", ""],
    ["Local", "Photography trip"],
    ["Photography", "Travel"],
    ["Local", "Trip, Travel, Photography"],
  ] as const) {
    const classify = await buildNeighbors([shelf("y", name)], new Map([["y", words]]), labelFor);
    expect(classify(source())).toBeUndefined();
  }
});

it("requires two recurring terms within one collection and a matching title, even when the same word appears twice", async () => {
  const classify = await buildNeighbors([shelf()], new Map(), labelFor);
  expect(classify(source("Kingfisher", "kingfisher"))).toBeUndefined();
  expect(classify(source("Morning", "hide/kingfisher"))).toBeUndefined();
  for (const samples of [
    [
      shelf("one-word", "Photography", { kingfisher: 2, hide: 1 }),
      shelf("other-word", "Photography", { kingfisher: 1, hide: 2 }),
    ],
    [shelf("minority", "Photography", recurring, 4)],
    [shelf("copies", "Photography", recurring, 1)],
  ])
    expect((await buildNeighbors(samples, new Map(), labelFor))(source())).toBeUndefined();
  const twoOfThree = await buildNeighbors(
    [shelf("meadow", "Photography", recurring, 3)],
    new Map(),
    labelFor,
  );
  expect(twoOfThree(source("Kingfisher hide", "walk"))?.clues).toEqual(["title", "library"]);
});

it("does not turn repeated host names, generic terms, or a duplicate of the source into independent support", async () => {
  const target = shelf();
  for (const profile of [
    { ...target, hosts: new Map([["kingfisher.test", 2]]) },
    {
      ...target,
      hosts: new Map([
        ["kingfisher-one.test", 1],
        ["kingfisher-two.test", 1],
      ]),
    },
    {
      ...target,
      evidence: new Map([
        ["guide", 2],
        ["kingfisher", 2],
      ]),
    },
    { ...target, urls: new Set([...source().urls, "web://field.test/second"]) },
  ])
    expect(
      (await buildNeighbors([profile], new Map(), labelFor))(source("Kingfisher hide guide")),
    ).toBeUndefined();
  const classify = await buildNeighbors([target], new Map(), labelFor);
  expect(
    classify({
      ...source(),
      page: singleSignals({ title: "Kingfisher", url: "https://hide.test/" }),
    }),
  ).toBeUndefined();
});

it("isolates sibling scope, sync state, managed folders and non-public hosts on both sides", async () => {
  const base = shelf();
  const classify = await buildNeighbors([base], new Map(), labelFor);
  for (const changes of [
    { parentId: "elsewhere" },
    { syncing: true },
    { unmodifiable: "managed" as const },
    { folderType: "other" as const },
  ]) {
    const altered = { ...base, folder: { ...base.folder, ...changes } };
    expect((await buildNeighbors([altered], new Map(), labelFor))(source())).toBeUndefined();
    expect(classify({ ...source(), folder: { ...source().folder, ...changes } })).toBeUndefined();
  }
  const privateShelf = { ...base, hosts: new Map([["localhost", 2]]) };
  expect((await buildNeighbors([privateShelf], new Map(), labelFor))(source())).toBeUndefined();
  expect(classify({ ...source(), hosts: new Map([["private.internal", 1]]) })).toBeUndefined();
  expect(classify(source("Login kingfisher hide"))).toBeUndefined();
  expect(classify({ ...source(), folder: { ...source().folder, totalCount: 2 } })).toBeUndefined();
  expect(
    (await buildNeighbors([base], new Map([["one", "private"]]), labelFor))(source()),
  ).toBeUndefined();
});

it("abstains for conflicting subjects in either order and never selects a prefix of crowded buckets", async () => {
  const a = shelf(),
    b = shelf("trip", "Travel");
  for (const profiles of [[a, b], [b, a], Array.from({ length: 100 }, (_, i) => shelf("f" + i))]) {
    const classify = await buildNeighbors(profiles, new Map(), labelFor);
    expect(classify(source())).toBeUndefined();
  }
});

it("honors cancellation while building the index", async () => {
  const cancel = vi.fn(async () => {
    throw new Error("closed");
  });
  await expect(buildNeighbors([shelf()], new Map(), labelFor, cancel)).rejects.toThrow("closed");
  expect(cancel).toHaveBeenCalledOnce();
});

it("respects an explicit conflicting topic on the source itself", async () => {
  const classify = await buildNeighbors([shelf()], new Map(), labelFor);
  const item = source();
  expect(classify({ ...item, folder: { ...item.folder, name: "Travel" } })).toBeUndefined();
});

it("can stop while indexing a single large collection", async () => {
  const large = {
    ...shelf(),
    evidence: new Map(Array.from({ length: 2000 }, (_, i) => ["entry" + i, 1])),
  };
  const checkpoint = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error("closed"));
  await expect(buildNeighbors([large], new Map(), labelFor, checkpoint)).rejects.toThrow("closed");
});
