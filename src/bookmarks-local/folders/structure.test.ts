import { expect, it } from "vitest";
import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { planFolders } from "./refactor";
import { suggestParents } from "./structure";

function folder(id: string, name: string, parent?: ManagerFolder): ManagerFolder {
  return {
    id,
    name,
    path: parent ? parent.path + " / " + name : name,
    parentId: parent?.id ?? "0",
    depth: parent ? parent.depth + 1 : 0,
    syncing: false,
    count: 0,
    totalCount: 0,
  };
}
const bar = folder("1", "Bookmarks bar");
const dev = folder("d", "Development", bar);
const ui = folder("u", "Front End", bar);
const hooks = folder("a", "React hooks", bar);
const inbox = folder("i", "Inbox", bar);
const react = new Map([[hooks.id, { topic: "React" }]]);

it("uses the nearest existing broader topic, then its established category", () => {
  expect(suggestParents([bar, dev, ui, hooks], react)).toEqual(new Map([["a", "u"]]));
  expect(suggestParents([bar, dev, hooks], react)).toEqual(new Map([["a", "d"]]));
  expect(
    suggestParents(
      [bar, dev, ui, hooks],
      new Map([["a", { topic: "React", category: "Reference" }]]),
    ),
  ).toEqual(new Map([["a", "u"]]));
});

it.each([
  ["Figma", "Design"],
  ["Kubernetes", "DevOps"],
  ["Kubernetes", "Infra"],
  ["PostgreSQL", "Databases"],
  ["Django", "Python"],
  ["Next.js", "React"],
  ["PyTorch", "Machine Learning"],
  ["React", "Front-end"],
  ["Python", "Development"],
])(
  "uses %s evidence in a vague folder under a neutral container to suggest %s",
  (topic, broader) => {
    const loose = folder("x", "Collection 12", inbox);
    const target = folder("y", broader, bar);
    const library = [loose, target, inbox, bar];
    const proposal = suggestParents(library, new Map([["x", { topic }]]));
    expect(proposal).toEqual(new Map([["x", "y"]]));
    expect(
      planFolders(library, [{ id: "x", name: loose.name, parentId: proposal.get("x")! }]).error,
    ).toBeUndefined();
  },
);

it("uses repeated category evidence for subjects outside the lexicon and never guesses from labels alone", () => {
  const travel = folder("t", "Travel", bar);
  const italy = folder("x", "Dolomites", bar);
  const folders = [bar, travel, italy, hooks, dev];
  expect(suggestParents(folders, new Map([["x", { topic: "Dolomites" }]]))).toEqual(new Map());
  expect(
    suggestParents(folders, new Map([["x", { topic: "Dolomites", category: "Travel" }]])),
  ).toEqual(new Map([["x", "t"]]));
  expect(suggestParents(folders, new Map([["x", { category: "Travel" }]]))).toEqual(
    new Map([["x", "t"]]),
  );
});

it("leaves intentional branches in place, even with generic containers inside them", () => {
  const work = folder("w", "Work", bar);
  const misc = folder("m", "Misc", work);
  const nested = folder("a", hooks.name, misc);
  expect(suggestParents([bar, work, misc, nested, ui], react)).toEqual(new Map());
  expect(suggestParents([bar, work, hooks, folder("u", ui.name, work)], react)).toEqual(new Map());
  expect(suggestParents([bar, dev, hooks, folder("u", ui.name, dev)], react)).toEqual(
    new Map([["a", "u"]]),
  );
});

it("never moves an existing branch or recommends a descendant as parent", () => {
  const child = folder("u", "Front End", hooks);
  expect(suggestParents([bar, hooks, child, dev], react)).toEqual(new Map());
});

it("never crosses Chrome roots, management or sync scopes", () => {
  const other = folder("2", "Other");
  const foreign = folder("z", ui.name, other);
  for (const tree of [
    [bar, hooks, other, foreign],
    [bar, hooks, { ...ui, unmodifiable: "managed" as const }],
    [bar, { ...hooks, unmodifiable: "managed" as const }, ui],
    [bar, hooks, { ...ui, syncing: true }],
    [{ ...bar, folderType: "managed" as const }, hooks, ui],
    [bar, hooks, { ...ui, folderType: "other" as const }],
    [{ ...bar, name: "Development" }, hooks],
  ])
    expect(suggestParents(tree, react)).toEqual(new Map());
  expect(suggestParents([bar, hooks, other, foreign, ui], react)).toEqual(new Map([["a", "u"]]));
});

it("declines ambiguous names, title conflicts and contradictory destination evidence", () => {
  expect(
    suggestParents([bar, hooks, ui, dev, folder("u2", "Frontend", inbox), inbox], react),
  ).toEqual(new Map());
  expect(suggestParents([bar, hooks, folder("u", "Front End hiring", bar)], react)).toEqual(
    new Map(),
  );
  expect(suggestParents([bar, ui, folder("a", "Finance", bar)], react)).toEqual(new Map());
  expect(suggestParents([bar, ui, folder("a", "React and Figma", bar)], react)).toEqual(new Map());
  expect(suggestParents([bar, ui, hooks], new Map([...react, ["u", { topic: "Figma" }]]))).toEqual(
    new Map(),
  );
});

it("reserves existing and competing sibling names before offering a move", () => {
  const taken = folder("child", " Ｒｅａｃｔ   HOOKS ", ui);
  expect(suggestParents([bar, hooks, ui, taken], react)).toEqual(new Map());
  const also = folder("b", "React Hooks", inbox);
  const both = new Map([...react, ["b", { topic: "React" }]]);
  expect(suggestParents([bar, inbox, hooks, ui, also], both)).toEqual(new Map());
});

it("keeps proposed destinations stationary and resolves choices independently of tree order", () => {
  const reactFolder = folder("react", "React", bar);
  const next = folder("next", "Next.js", bar);
  const folders = [bar, ui, reactFolder, next, hooks];
  const signals = new Map([
    ...react,
    ["react", { topic: "React" }],
    ["next", { topic: "Next.js" }],
  ]);
  const expected = new Map([
    ["next", "react"],
    ["a", "u"],
  ]);
  expect(suggestParents(folders, signals)).toEqual(expected);
  expect(suggestParents(folders.reverse(), signals)).toEqual(expected);
});

it("treats aliases in folder titles as destinations, not as proof about an unrelated repeated word", () => {
  const misc = folder("x", "Misc", bar);
  expect(suggestParents([bar, dev, misc], new Map([["x", { topic: "Platform" }]]))).toEqual(
    new Map(),
  );
});

it("does not recommend a branch when an ancestor's evidence contradicts its name", () => {
  const front = folder("u", "Front End", dev);
  const signals = new Map([...react, ["d", { topic: "Figma" }]]);
  expect(suggestParents([bar, dev, front, hooks], signals)).toEqual(new Map());
});
