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
const inbox = { ...folder("i", "Inbox", bar), count: 1, totalCount: 1 };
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

it.each(["Docs & References", "Documentation", "Reference", "References", "Docs and Reference"])(
  "recognizes a unique %s folder independently of the topics saved directly inside",
  (name) => {
    const docs = folder("refs", name, bar);
    const source = folder("api", "API guides", inbox);
    const signals = new Map([
      ["api", { reference: true, pages: 3, category: "Development" }],
      ["refs", { topic: "Python", category: "Development" }],
    ]);
    expect(suggestParents([source, inbox, bar, dev, docs], signals)).toEqual(
      new Map([["api", "refs"]]),
    );
  },
);

it("uses positive Q&A evidence even without a topic, and leaves unrelated or unsupported branches alone", () => {
  const docs = folder("refs", "Docs & References", bar);
  const questions = folder("q", "Questions & Answers", bar);
  const work = folder("work", "Client work", bar);
  const source = folder("x", "API guides", work);
  const travel = folder("t", "Travel", bar);
  const weak = folder("w", "API glossary", bar);
  const unsupported = folder("u", "Developer documentation", bar);
  const refs = folder("r", "API docs", bar);
  const leaf = folder("l", "Guides", refs);
  const rows = [bar, docs, questions, work, source, travel, weak, unsupported, refs, leaf];
  const signals = new Map([
    ["q", { reference: true }],
    ["x", { reference: true }],
    ["t", { reference: true, category: "Travel" }],
    ["w", { reference: true, pages: 1 }],
    ["u", { reference: false }],
    ["r", { reference: true }],
  ]);
  expect(suggestParents(rows, signals)).toEqual(new Map([["q", "refs"]]));
});

it("skips competing reference folders, protected or foreign targets and colliding leaves", () => {
  const other = folder("2", "Other");
  const docs = folder("refs", "Documentation", bar);
  const source = folder("a", "Stack Overflow", bar);
  const work = folder("work", "Personal", bar);
  const signals = new Map([["a", { reference: true, pages: 4 }]]);
  for (const targets of [
    [docs, folder("dup", "Docs & References", inbox)],
    [folder("c", "Client references", bar)],
    [other, folder("c", "Documentation", other)],
    [work, folder("c", "Reference", work)],
    [{ ...docs, syncing: true }],
    [{ ...docs, unmodifiable: "managed" as const }],
    [docs, folder("c", "STACK OVERFLOW", docs)],
  ])
    expect(suggestParents([bar, source, inbox, ...targets], signals)).toEqual(new Map());
});

it.each([
  ["Vue", "Vue3", "Vue Component Library"],
  ["Svelte", "Svelte4", "Svelte Animation Library"],
])(
  "groups precise %s siblings without flattening the version branch",
  (topic, version, specific) => {
    const learning = folder("learning", "Learning", bar);
    const base = folder("base", topic, learning);
    const child = folder("child", version, learning);
    const nested = folder("nested", "Examples", child);
    const detail = folder("detail", specific, learning);
    const library = [bar, learning, base, child, nested, detail, dev];
    const signals = new Map([
      ["base", { topic }],
      ["child", { topic }],
      ["detail", { topic }],
    ]);
    const moves = suggestParents(library, signals);
    expect(moves).toEqual(
      new Map([
        ["child", "base"],
        ["detail", "base"],
      ]),
    );
    expect(
      planFolders(library, [{ id: child.id, name: child.name, parentId: moves.get("child")! }])
        .changes,
    ).toContainEqual({
      id: "nested",
      before: nested.path,
      after: base.path + " / " + version + " / Examples",
    });
  },
);

it("does not infer sibling membership from a shared word or an ambiguous base", () => {
  const base = folder("base", "Vue", bar);
  const project = folder("w", "Client work", bar);
  const version = folder("x", "Vue3", bar);
  const signal = new Map([["x", { topic: "Vue", pages: 4 }]]);
  for (const source of ["Vuepoint", "Vue3D", "Old Vue", "Vue and Figma", "Vue"]) {
    expect(suggestParents([bar, base, folder("x", source, bar)], signal)).toEqual(new Map());
  }
  expect(suggestParents([bar, base, version], new Map())).toEqual(new Map());
  expect(suggestParents([bar, base, version], new Map([["x", { topic: "Angular" }]]))).toEqual(
    new Map(),
  );
  expect(
    suggestParents([bar, base, version], new Map([["x", { topic: "Vue", pages: 1 }]])),
  ).toEqual(new Map());
  expect(suggestParents([bar, base, version, folder("b2", "VUE", bar)], signal)).toEqual(new Map());
  expect(suggestParents([bar, base, folder("x", "Vue3", inbox), inbox], signal)).toEqual(new Map());
  expect(
    suggestParents(
      [bar, project, folder("x", "Vue3", project), folder("v", "Vue", project)],
      signal,
    ),
  ).toEqual(new Map());
  expect(
    suggestParents(
      [bar, folder("base", "Garden", bar), folder("x", "Garden spring notes", bar)],
      new Map([["x", { topic: "Garden" }]]),
    ),
  ).toEqual(new Map());
});

it("keeps sibling destinations stationary even when they are eligible for a reference move", () => {
  const base = folder("base", "Vue", bar);
  const version = folder("x", "Vue3", bar);
  const docs = folder("refs", "Documentation", bar);
  const signals = new Map([
    ["base", { topic: "Vue", reference: true, pages: 3 }],
    ["x", { topic: "Vue", reference: true, pages: 3 }],
  ]);
  const rows = [bar, base, version, docs, dev];
  expect(suggestParents(rows, signals)).toEqual(new Map([["x", "base"]]));
  expect(suggestParents(rows.reverse(), signals)).toEqual(new Map([["x", "base"]]));
});

it("never moves across sync or management boundaries, including protected children of a version", () => {
  const vue = folder("v", "Vue", bar);
  const version = folder("x", "Vue3", bar);
  const signals = new Map([["x", { topic: "Vue", pages: 2 }]]);
  for (const descendant of [
    { ...folder("c", "Child", version), unmodifiable: "managed" as const },
    { ...folder("c", "Synced child", version), syncing: true },
  ]) {
    expect(suggestParents([bar, vue, version, descendant], signals)).toEqual(new Map());
  }
  for (const tree of [
    [bar, { ...vue, syncing: true }, version],
    [bar, { ...vue, unmodifiable: "managed" as const }, version],
    [bar, vue, version, folder("clash", "Vue3", vue)],
    [bar, version, folder("v", "Vue", version)],
  ]) {
    expect(suggestParents(tree, signals)).toEqual(new Map());
  }
});

it("requires a genuine qualifier and can use a one-word suffix with direct support", () => {
  const vue = folder("v", "Vue", bar);
  const detail = folder("x", "Vue-components", bar);
  const signals = new Map([["x", { topic: "Vue", pages: 2 }]]);
  expect(suggestParents([bar, vue, detail], signals)).toEqual(new Map([["x", "v"]]));
  expect(suggestParents([bar, vue, detail, folder("child", "Work", detail)], signals)).toEqual(
    new Map(),
  );
});

it.each([
  "Ask Ubuntu",
  "Askubuntu",
  "Super User",
  "Server Fault",
  "MDN Web Docs",
  "Flutter API",
  "api.flutter.dev",
  "Stack Exchange",
])("trusts the analyzer's verified %s reference even without topic or category votes", (name) => {
  const docs = folder("d", "Docs & References", bar);
  const site = folder("x", name, bar);
  expect(
    suggestParents([bar, docs, site], new Map([["x", { reference: true, pages: 2 }]])),
  ).toEqual(new Map([["x", "d"]]));
});

it("does not relocate a version branch with conflicting subjects in nested folders", () => {
  const base = folder("v", "Vue", bar);
  const version = folder("x", "Vue3", bar);
  const sub = folder("other", "Materials", version);
  const child = folder("n", "Finance", sub);
  const tree = [bar, version, base, sub, child];
  const signals = new Map([["x", { topic: "Vue", pages: 3 }]]);
  expect(suggestParents(tree, signals).size).toBe(0);
  expect(
    suggestParents(
      [...tree.slice(0, 4), { ...child, name: "Notes" }],
      new Map([...signals, ["n", { topic: "Python", pages: 3 }]]),
    ),
  ).toEqual(new Map());
});

it("keeps a child in a user folder even when multiple independent moves compete to leave it", () => {
  const container = folder("group", "Inbox", bar);
  const loose = folder("x", "React forms", container);
  const other = folder("y", "React animations", container);
  const tree = [bar, container, loose, other, dev];
  const signals = new Map([
    ["x", { topic: "React" }],
    ["y", { topic: "React" }],
  ]);
  const moves = suggestParents(tree, signals);
  expect(moves.size).toBe(1);
  expect(suggestParents([...tree].reverse(), signals)).toEqual(moves);
  expect(suggestParents([...tree, folder("z", "Project", container)], signals)).toEqual(
    new Map([
      ["x", "d"],
      ["y", "d"],
    ]),
  );
});
