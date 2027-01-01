import { afterEach, expect, it, vi } from "vitest";
import { BOOKMARK_DATA_KEYS } from "../../lib/bookmarks/data-keys";
import { projectTree } from "../../lib/bookmarks/manager";
import { DUPLICATE_UNDO_KEY } from "../duplicate-undo";
import { CONSENT_KEY } from "../consent";
import { planCleanup, type CleanupOperation } from "./cleanup-plan";
import { applyCleanup, finishCleanup } from "./cleanup-apply";
import { invertCleanup } from "./cleanup-undo";
import type { CleanupReceipt } from "./cleanup-receipt";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("recreates nested empty folders parent-first and clamps restore indexes", async () => {
  const created: chrome.bookmarks.CreateDetails[] = [];
  vi.stubGlobal("chrome", {
    bookmarks: {
      getChildren: async (id: string) => (id === "parent" ? [{ id: "only" }] : []),
      create: async (details: chrome.bookmarks.CreateDetails) => {
        created.push(details);
        return { id: details.title === "Parent" ? "new-parent" : "new-child", ...details };
      },
      move: vi.fn(),
      remove: vi.fn(),
    },
  });
  const receipt: CleanupReceipt = {
    token: "sample",
    created: [],
    moved: [],
    removed: [
      { id: "child", title: "Child", parentId: "parent-old", index: 0 },
      { id: "parent-old", title: "Parent", parentId: "parent", index: 9 },
    ],
  };
  await invertCleanup(receipt);
  expect(created.map((row) => row.title)).toEqual(["Parent", "Child"]);
  expect(created[0]?.index).toBe(1);
  expect(created[1]?.parentId).toBe("new-parent");
});

function stubLocks() {
  vi.stubGlobal("navigator", {
    locks: {
      request: (
        _name: string,
        call: object | (() => Promise<unknown>),
        callback?: (lock: object) => Promise<unknown>,
      ) => (typeof call === "function" ? call() : callback!({})),
    },
  });
}

function nestedRemovals() {
  const old = { id: "old", title: "Old", parentId: "user", syncing: false };
  const other = { ...old, id: "other", title: "Other" };
  const kept = { ...old, id: "kept", title: "Inbox" };
  const user = {
    id: "user",
    title: "Projects",
    parentId: "bar",
    syncing: false,
    children: [old, other, kept],
  };
  const tree = [{ id: "bar", title: "Bar", parentId: "0", syncing: false, children: [user] }];
  const review = { ...projectTree(tree), contexts: new Map<string, string>() };
  // getTree returns the reviewed state, then get / getChildren see live changes.
  const siblings = [...user.children];
  const remove = vi.fn(async (id: string) => {
    siblings.splice(
      siblings.findIndex((child) => child.id === id),
      1,
    );
  });
  const create = vi.fn(async (details: chrome.bookmarks.CreateDetails) => ({
    ...old,
    ...details,
    id: "restored",
  }));
  stubLocks();
  vi.stubGlobal("chrome", {
    bookmarks: {
      getTree: async () => tree,
      get: async (id: string) => siblings.filter((child) => child.id === id),
      getChildren: async (id: string) => (id === "user" ? siblings : []),
      create,
      remove,
    },
    storage: {
      local: { get: async () => ({ [CONSENT_KEY]: true }) },
      session: { get: async () => ({}), set: vi.fn() },
    },
  });
  const operations = [old, other].map(({ id }) => ({ type: "remove" as const, id }));
  return { siblings, remove, create, run: () => applyCleanup(operations, review) };
}

it("stops a nested removal when its protected sibling disappears during a batch", async () => {
  const { siblings, remove, create, run } = nestedRemovals();
  remove.mockImplementationOnce(async () => {
    siblings.shift(); // Our first removal succeeded.
    siblings.pop(); // Another writer removed Inbox before the second removal.
  });
  await expect(run()).rejects.toThrow("stale");
  expect(remove).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ title: "Old", parentId: "user" }));
});

it("detects a same-count sibling substitution before making a removal", async () => {
  const { siblings, remove, run } = nestedRemovals();
  siblings[2] = { ...siblings[2]!, id: "replacement" };
  await expect(run()).rejects.toThrow("stale");
  expect(remove).not.toHaveBeenCalled();
});

it("allows the approved batch to remove two siblings under the same parent", async () => {
  const { siblings, run } = nestedRemovals();
  const receipt = await run();
  expect(receipt.removed.map(({ id }) => id)).toEqual(["old", "other"]);
  expect(siblings.map(({ id }) => id)).toEqual(["kept"]);
});

function collection(family: boolean) {
  type Node = chrome.bookmarks.BookmarkTreeNode;
  const folder = (id: string, title: string, children: Node[]): Node => {
    for (const child of children) child.parentId = id;
    return { id, title, children, syncing: false };
  };
  const link = (id: string): Node => ({
    id,
    title: id,
    url: "https://photo.test/" + id,
    syncing: false,
  });
  const left = folder("left", "Unsplash", [link("dunes")]);
  const right = folder("right", "Pexels", family ? [link("lake"), link("forest")] : [link("lake")]);
  const parent = folder("parent", "Image library", [left, right]);
  const ancestor = folder("ancestor", "Hobbies", [parent]);
  const bar = folder("bar", "Bar", [ancestor]);
  bar.parentId = "0";
  const review = { ...projectTree([bar]), contexts: new Map<string, string>() };
  const sources = { source: left.id, companions: [right.id] };
  const plan = planCleanup(
    review,
    [
      family
        ? { ...sources, kind: "merge", reason: "family", name: "Stock photos" }
        : { ...sources, kind: "single", reason: "subject", name: "Photography", clues: ["title"] },
    ],
    new Set([left.id]),
  );
  const nodes = [bar, ancestor, parent, left, right];
  const create = vi.fn(async ({ title }: chrome.bookmarks.CreateDetails) => {
    const wrapper = folder("wrapper", title!, []);
    wrapper.parentId = parent.id;
    parent.children!.push(wrapper);
    nodes.push(wrapper);
    return wrapper;
  });
  const move = vi.fn(async (id: string, { parentId }: chrome.bookmarks.MoveDestination) => {
    const node = nodes.find((item) => item.id === id)!;
    parent.children!.splice(parent.children!.indexOf(node), 1);
    node.parentId = parentId!;
    nodes.find((item) => item.id === parentId)!.children!.push(node);
    return node;
  });
  const set = vi.fn();
  const local: Record<string, unknown> = { [CONSENT_KEY]: true };
  stubLocks();
  vi.stubGlobal("chrome", {
    bookmarks: {
      getTree: async () => [bar],
      get: async (id: string) => structuredClone(nodes.filter((node) => node.id === id)),
      getChildren: async (id: string) =>
        structuredClone(nodes.find((node) => node.id === id)!.children),
      create,
      move,
    },
    storage: {
      local: { get: async () => local },
      session: { get: async () => ({}), set },
    },
  });
  return {
    create,
    move,
    set,
    applyAfterLearning(folderName: string) {
      local[BOOKMARK_DATA_KEYS.rules] = [
        {
          scope: "host",
          key: "photo.test",
          folderName,
          hits: 1,
          misses: 0,
          lastUsed: 5,
          taught: true,
        },
      ];
      return applyCleanup(plan.operations, review);
    },
  };
}

it.each([
  [false, "photography"],
  [false, "Image Library"],
  [true, "stock photos"],
  [true, "HOBBIES"],
  [true, "Pexels"],
] as const)(
  "refuses a reviewed collection (family %s) after learning %s, before native writes",
  async (family, name) => {
    const { create, move, set, applyAfterLearning } = collection(family);
    await expect(applyAfterLearning(name)).rejects.toThrow("stale");
    expect(create).not.toHaveBeenCalled();
    expect(move).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  },
);

it.each([true, false])(
  "allows a reviewed collection (family %s) after learning an unrelated name",
  async (family) => {
    const { create, move, applyAfterLearning } = collection(family);
    const receipt = await applyAfterLearning("Recipes");
    expect(create).toHaveBeenCalledOnce();
    expect(move.mock.calls).toEqual([
      ["left", { parentId: "wrapper" }],
      ["right", { parentId: "wrapper" }],
    ]);
    expect(receipt.removed).toEqual([]);
  },
);

function nativeCollection({
  nested = false,
  crossRoot = false,
  mixed = false,
  pages = false,
} = {}) {
  type Node = chrome.bookmarks.BookmarkTreeNode;
  const nodes = new Map<string, Node>();
  const children = (id: string) => nodes.get(id)!.children!;
  const positions = (parentId: string) => {
    children(parentId).forEach((node, index) => Object.assign(node, { parentId, index }));
  };
  function add(id: string, title: string, items: Node[] | string): Node {
    const node: Node = {
      id,
      title,
      syncing: false,
      ...(typeof items === "string" ? { url: items } : { children: items }),
    };
    nodes.set(id, node);
    if (node.children) positions(id);
    return node;
  }
  const a = add("a", "Links", [
    add("camera", "Aperture and shutter speed", "https://studio.test/lens/exposure"),
  ]);
  const b = add("b", "Saved", [
    add("chart", "Flowchart diagram with connectors", "https://chart.test/diagram"),
  ]);
  const north = add("north", "North", [add("journal", "Journal", "https://journal.test/"), a]);
  const papers = add("papers", "Papers", "https://papers.test/");
  const south = add("south", "South", [b, nested ? add("branch", "Branch", [papers]) : papers]);
  const items = mixed
    ? [
        add("docs", "Docs", [add("api", "API", "https://docs.test/api")]),
        a,
        add("reference", "Documentation", [add("help", "Help", "https://docs.test/help")]),
        b,
      ]
    : crossRoot
      ? [south]
      : [north, south];
  const direct = () =>
    add("dev", "Developer", [
      add("components", "React components", "https://sample.test/a"),
      add("flask", "Python flask", "https://sample.test/c"),
      add("hooks", "React hooks", "https://sample.test/b"),
      add("packages", "Python packages", "https://sample.test/d"),
    ]);
  const other = add("other", "Other bookmarks", pages ? [direct()] : items);
  other.folderType = "other";
  const roots = [other];
  if (crossRoot) {
    const bar = add("bar", "Bookmarks bar", [north]);
    bar.folderType = "bookmarks-bar";
    roots.unshift(bar);
  }
  const tree = [add("0", "", roots)];
  const review = { ...projectTree(tree), contexts: new Map<string, string>() };
  const operations: CleanupOperation[] = pages
    ? [
        { type: "create", key: "mixed:components", title: "React", parentId: "dev", mixed: true },
        { type: "move", id: "components", parentId: "mixed:components" },
        { type: "move", id: "hooks", parentId: "mixed:components" },
      ]
    : mixed
      ? planCleanup(
          review,
          [
            { kind: "merge", source: "docs", target: "reference", reason: "names" },
            {
              kind: "single",
              source: "a",
              companions: ["b"],
              name: "Visual arts",
              reason: "family",
            },
          ],
          new Set(["docs", "a"]),
        ).operations
      : [
          {
            type: "create",
            key: "native:a",
            title: "Visual arts",
            parentId: "other",
            native: true,
          },
          { type: "move", id: "a", parentId: "native:a" },
          { type: "move", id: "b", parentId: "native:a" },
        ];
  const ids = (parentId: string) => children(parentId).map((child) => child.id);
  const detach = (id: string) => {
    const node = nodes.get(id)!;
    children(node.parentId!).splice(node.index!, 1);
    positions(node.parentId!);
    return node;
  };
  const create = vi.fn(async ({ title, parentId, index }: chrome.bookmarks.CreateDetails) => {
    const created = add(
      title === "Docs" ? "restored" : nodes.has("wrapper") ? "wrapper2" : "wrapper",
      title!,
      [],
    );
    children(parentId!).splice(index ?? children(parentId!).length, 0, created);
    positions(parentId!);
    return structuredClone(created);
  });
  const move = vi.fn(async (id: string, { parentId, index }: chrome.bookmarks.MoveDestination) => {
    const node = detach(id);
    children(parentId!).splice(index ?? children(parentId!).length, 0, node);
    positions(parentId!);
    return structuredClone(node);
  });
  const remove = vi.fn(async (id: string) => {
    detach(id);
    nodes.delete(id);
  });
  const storage: Record<string, unknown> = {};
  const rules: Record<string, unknown> = { [CONSENT_KEY]: true };
  stubLocks();
  vi.stubGlobal("chrome", {
    bookmarks: {
      getTree: async () => structuredClone(tree),
      get: async (id: string) => structuredClone(nodes.has(id) ? [nodes.get(id)] : []),
      getChildren: async (id: string) =>
        structuredClone(children(id).map(({ children: _, ...node }) => node)),
      getSubTree: async (id: string) => structuredClone([nodes.get(id)]),
      create,
      move,
      remove,
    },
    storage: {
      local: { get: async () => rules },
      session: {
        get: async () => structuredClone(storage),
        set: async (next: Record<string, unknown>) => Object.assign(storage, structuredClone(next)),
        remove: async (key: string) => delete storage[key],
      },
    },
  });
  return {
    run: () => applyCleanup(operations, review),
    operations,
    storage,
    rules,
    create,
    move,
    remove,
    detach,
    ids,
    nodes,
  };
}

it("groups direct pages without moving their parent and restores exact order across multiple groups", async () => {
  const { run, ids, operations, storage } = nativeCollection({ pages: true });
  const before = ids("dev");
  operations.push(
    { type: "create", key: "mixed:flask", title: "Python", parentId: "dev", mixed: true },
    { type: "move", id: "flask", parentId: "mixed:flask" },
    { type: "move", id: "packages", parentId: "mixed:flask" },
  );
  const receipt = await run();
  expect(ids("other")).toEqual(["dev"]);
  expect(ids("dev")).toEqual(["wrapper", "wrapper2"]);
  expect(ids("wrapper")).toEqual(["components", "hooks"]);
  expect(ids("wrapper2")).toEqual(["flask", "packages"]);
  expect(receipt.removed).toEqual([]);
  await finishCleanup(receipt, true);
  expect(ids("dev")).toEqual(before);
  expect(storage).toEqual({});
});

it.each([
  "partial",
  "duplicate",
  "unrelated",
  "folder",
  "remove",
  "learned",
  "protected",
  "pending",
] as const)("rejects a %s page group before creating anything", async (change) => {
  const { run, operations, nodes, rules, storage, create, move, remove } = nativeCollection({
    pages: true,
  });
  if (change === "partial") operations.pop();
  if (change === "duplicate") operations.push(operations[1]!);
  if (change === "unrelated")
    operations[2] = { type: "move", id: "flask", parentId: "mixed:components" };
  if (change === "folder")
    operations[2] = { type: "move", id: "dev", parentId: "mixed:components" };
  if (change === "remove") operations.push({ type: "remove", id: "dev" });
  if (change === "protected") nodes.get("hooks")!.unmodifiable = "managed";
  if (change === "learned")
    rules[BOOKMARK_DATA_KEYS.rules] = [
      {
        scope: "host",
        key: "sample.test",
        folderName: "Developer",
        hits: 1,
        misses: 0,
        lastUsed: 5,
        taught: true,
      },
    ];
  if (change === "pending")
    storage[DUPLICATE_UNDO_KEY] = {
      parentId: "dev",
      title: "Earlier page",
      url: "https://example.test/path",
      index: 0,
    };
  await expect(run()).rejects.toThrow(change === "pending" ? "pending" : "stale");
  expect(create).not.toHaveBeenCalled();
  expect(move).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

it.each(["source", "sibling", "last move", "failed move"] as const)(
  "rolls back direct page groups after a changed %s",
  async (change) => {
    const { run, ids, nodes, move, remove, storage } = nativeCollection({ pages: true });
    const before = ids("dev");
    const original = move.getMockImplementation()!;
    move.mockImplementationOnce(async (id, destination) => {
      const result = await original(id, destination);
      if (change === "source") nodes.get("dev")!.title = "Another folder";
      if (change === "sibling") nodes.get("flask")!.title = "Edited while moving";
      return result;
    });
    move.mockImplementationOnce(async (id, destination) => {
      if (change === "failed move") throw new Error("Chrome rejected the move");
      const result = await original(id, destination);
      if (change === "last move") nodes.get("dev")!.title = "Edited at completion";
      return result;
    });
    await expect(run()).rejects.toThrow(
      change === "failed move" ? "Chrome rejected the move" : "stale",
    );
    expect(ids("dev")).toEqual(before);
    expect(remove).toHaveBeenCalledWith("wrapper");
    expect(storage).toEqual({});
  },
);

it("preserves a manually changed bookmark and the mixed group receipt on Undo", async () => {
  const { run, nodes, move, ids, storage } = nativeCollection({ pages: true });
  const receipt = await run();
  nodes.get("components")!.title = "Edited manually";
  await expect(finishCleanup(receipt, true)).rejects.toThrow("stale");
  expect(ids("wrapper")).toEqual(["components", "hooks"]);
  expect(move).toHaveBeenCalledTimes(2);
  expect(Object.keys(storage)).toHaveLength(1);
});

it("restores sibling order when a merge removed an earlier folder before a group move", async () => {
  const { run, ids } = nativeCollection({ mixed: true });
  const receipt = await run();
  expect(ids("other")).toEqual(["reference", "wrapper"]);
  await finishCleanup(receipt, true);
  expect(ids("other")).toEqual(["restored", "a", "reference", "b"]);
  expect(ids("restored")).toEqual(["api"]);
  expect(ids("reference")).toEqual(["help"]);
});

it.each([0, 1])(
  "rejects a partial group with %d members before creating an empty folder or applying a merge",
  async (count) => {
    const { run, operations, create, move } = nativeCollection({ mixed: true });
    operations.splice(3 + count);
    await expect(run()).rejects.toThrow("stale");
    expect(create).not.toHaveBeenCalled();
    expect(move).not.toHaveBeenCalled();
  },
);

it("rolls back a merge before moving a sibling group if its contents changed", async () => {
  const { run, create, move, nodes, ids } = nativeCollection({ mixed: true });
  const original = create.getMockImplementation()!;
  create.mockImplementationOnce(async (details) => {
    const wrapper = await original(details);
    nodes.get("camera")!.url = "https://example.test/changed";
    return wrapper;
  });
  await expect(run()).rejects.toThrow("stale");
  expect(move.mock.calls.map(([id]) => id)).toEqual(["api", "api"]);
  expect(ids("other")).toEqual(["restored", "a", "reference", "b"]);
  expect(ids("restored")).toEqual(["api"]);
});

it.each(["added page", "renamed page", "removed page", "new folder"] as const)(
  "leaves an edited group in place when Undo finds this change: %s",
  async (change) => {
    const { run, nodes, detach, ids, move, create, remove, storage } = nativeCollection();
    const receipt = await run();
    if (change === "added page" || change === "new folder") {
      nodes.get("a")!.children!.push({
        id: "new",
        title: "Manual",
        parentId: "a",
        syncing: false,
        ...(change === "added page" ? { url: "https://example.test/" } : {}),
      });
    } else if (change === "renamed page") nodes.get("camera")!.title = "New title";
    else detach("camera");
    await expect(finishCleanup(receipt, true)).rejects.toThrow("stale");
    expect(ids("wrapper")).toEqual(["a", "b"]);
    expect(move).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenCalledOnce();
    expect(remove).not.toHaveBeenCalled();
    expect(Object.keys(storage)).toHaveLength(1);
  },
);

it("groups cross-branch singleton folders intact and undoes them at their original sibling indexes", async () => {
  const { run, ids, storage } = nativeCollection();
  const receipt = await run();
  expect(ids("wrapper")).toEqual(["a", "b"]);
  expect(ids("a")).toEqual(["camera"]);
  expect(ids("b")).toEqual(["chart"]);
  expect(ids("north")).toEqual(["journal"]);
  expect(ids("south")).toEqual(["papers"]);
  expect(receipt.removed).toEqual([]);
  await finishCleanup(receipt, true);
  expect(ids("north")).toEqual(["journal", "a"]);
  expect(ids("south")).toEqual(["b", "papers"]);
  expect(ids("other")).toEqual(["north", "south"]);
  expect(storage).toEqual({});
});

it("refuses cross-parent moves without a reviewed native collection", async () => {
  const { operations, run, create } = nativeCollection();
  operations[0] = { type: "create", key: "native:a", title: "Visual arts", parentId: "other" };
  await expect(run()).rejects.toThrow("stale");
  expect(create).not.toHaveBeenCalled();
});

it("revalidates a native collection inside the operation lock before creating anything", async () => {
  const { operations, run, create } = nativeCollection();
  operations.push({ type: "remove", id: "north" });
  await expect(run()).rejects.toThrow("stale");
  expect(create).not.toHaveBeenCalled();
});

it.each(["member", "page", "sibling", "nested", "target", "collision", "sourcePath"] as const)(
  "rolls back an earlier native move if the next %s changes during apply",
  async (change) => {
    const { run, ids, nodes, move, remove, detach, storage } = nativeCollection({
      nested: change === "nested",
    });
    const original = move.getMockImplementation()!;
    move.mockImplementationOnce(async (id, destination) => {
      const result = await original(id, destination);
      if (change === "member")
        nodes
          .get("b")!
          .children!.push({ id: "extra", parentId: "b", title: "Extra", syncing: false });
      if (change === "page") nodes.get("chart")!.title = "Unreviewed";
      if (change === "sibling" || change === "nested") detach("papers");
      if (change === "collision") nodes.get("north")!.title = "  VISUAL arts  ";
      if (change === "sourcePath") nodes.get("south")!.title = "Another branch";
      if (change === "target") nodes.get("other")!.title = "Renamed";
      return result;
    });
    await expect(run()).rejects.toThrow("stale");
    expect(move.mock.calls.map(([id]) => id)).toEqual(["a", "a"]);
    expect(ids("north")).toEqual(["journal", "a"]);
    expect(ids("south")).toContain("b");
    expect(remove).toHaveBeenCalledWith("wrapper");
    expect(storage).toEqual({});
  },
);

it("restores native members across desktop roots with a nested retained bookmark", async () => {
  const { run, ids } = nativeCollection({ nested: true, crossRoot: true });
  const receipt = await run();
  expect(ids("other")).toEqual(["south", "wrapper"]);
  expect(ids("branch")).toEqual(["papers"]);
  await finishCleanup(receipt, true);
  expect(ids("north")).toEqual(["journal", "a"]);
  expect(ids("south")).toEqual(["b", "branch"]);
  expect(ids("bar")).toEqual(["north"]);
  expect(ids("other")).toEqual(["south"]);
});

it("preserves the parent of a pending deleted bookmark before a native collection", async () => {
  const { run, storage, create } = nativeCollection();
  storage[DUPLICATE_UNDO_KEY] = {
    parentId: "b",
    title: "Earlier page",
    url: "https://example.test/path",
    index: 0,
  };
  await expect(run()).rejects.toThrow("pending");
  expect(create).not.toHaveBeenCalled();
});

it("keeps a manually renamed wrapper and its remaining recovery record on rollback", async () => {
  const { run, nodes, move, ids, remove, storage } = nativeCollection();
  const original = move.getMockImplementation()!;
  move.mockImplementationOnce(async (id, destination) => {
    const result = await original(id, destination);
    nodes.get("wrapper")!.title = "My collection";
    return result;
  });
  await expect(run()).rejects.toThrow("rollback-incomplete");
  expect(move.mock.calls.map(([id]) => id)).toEqual(["a", "a"]);
  expect(ids("north")).toEqual(["journal", "a"]);
  expect(ids("wrapper")).toEqual([]);
  expect(remove).not.toHaveBeenCalled();
  expect(Object.values(storage)).toEqual([
    expect.objectContaining({
      moved: [],
      created: [{ id: "wrapper", title: "Visual arts", parentId: "other" }],
    }),
  ]);
});

it("refuses a folder move into a pre-existing branch without an approved group", async () => {
  const { run, move, operations } = nativeCollection();
  operations.splice(0, operations.length, { type: "move", id: "a", parentId: "south" });
  await expect(run()).rejects.toThrow("stale");
  expect(move).not.toHaveBeenCalled();
});

it("stops before creating a duplicate when a moved member is renamed during the batch", async () => {
  const { run, move, nodes, ids } = nativeCollection();
  const original = move.getMockImplementation()!;
  move.mockImplementationOnce(async (id, destination) => {
    const result = await original(id, destination);
    nodes.get("a")!.title = "Saved";
    return result;
  });
  await expect(run()).rejects.toThrow("rollback-incomplete");
  expect(ids("wrapper")).toEqual(["a"]);
  expect(ids("south")).toEqual(["b", "papers"]);
  expect(move).toHaveBeenCalledOnce();
});
