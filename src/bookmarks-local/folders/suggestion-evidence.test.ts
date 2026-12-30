import { afterEach, expect, it, vi } from "vitest";
import { BOOKMARK_DATA_KEYS, COLLECTION_LOCKS } from "../../lib/bookmarks/data-keys";
import { projectTree } from "../../lib/bookmarks/manager";
import { CONSENT_KEY } from "../consent";
import { applyBatch } from "./changes";

type Node = chrome.bookmarks.BookmarkTreeNode;
function fixture() {
  const first: Node = {
    id: "first",
    title: "React hooks",
    url: "https://react.dev/hooks",
    dateAdded: 10,
    parentId: "a",
    syncing: false,
  };
  const second: Node = {
    ...first,
    id: "second",
    title: "React components",
    url: "https://react.dev/components",
    parentId: "b",
  };
  const a: Node = {
    id: "a",
    title: "Learning",
    children: [first],
    parentId: "bar",
    syncing: false,
  };
  const b: Node = {
    id: "b",
    title: "Articles",
    children: [second],
    parentId: "bar",
    syncing: false,
  };
  const bar: Node = { id: "bar", title: "Bar", children: [a, b], parentId: "0", syncing: false };
  const tree: Node[] = [{ id: "0", title: "", children: [bar], syncing: false }];
  const { folders, bookmarks } = projectTree(tree);
  const batch = {
    snapshot: folders,
    evidence: bookmarks,
    contexts: new Map<string, string>(),
    edits: [{ id: "a", name: "React", parentId: "bar" }],
    keywords: new Map<string, string>(),
  };
  const native = [bar, a, b, first, second];
  const find = (id: string) => native.find((node) => node.id === id)!;
  const getTree = vi.fn(async () => structuredClone(tree));
  const update = vi.fn(async (id: string, change: { title: string }) =>
    Object.assign(find(id), change),
  );
  const local: Record<string, unknown> = { [CONSENT_KEY]: true };
  const set = vi.fn(async (entries: Record<string, unknown>) => {
    Object.assign(local, entries);
  });
  const locked = vi.fn(() => {});
  const held = new Set<string>();
  vi.stubGlobal("navigator", {
    locks: {
      async request(
        name: string,
        operation: (() => Promise<unknown>) | object,
        callback?: (lock: object) => Promise<unknown>,
      ) {
        if (name === "foldsby-bookmark-operation") locked();
        held.add(name);
        try {
          return await (typeof operation === "function" ? operation() : callback!({}));
        } finally {
          held.delete(name);
        }
      },
    },
  });
  vi.stubGlobal("chrome", {
    bookmarks: {
      getTree,
      update,
      get: async (ids: string[]) => ids.map(find),
      getChildren: async (id: string) => find(id).children,
    },
    storage: {
      local: { get: async (name: string) => ({ [name]: local[name] }), set },
      session: { get: async () => ({}) },
    },
  });
  return { batch, first, second, a, b, bar, getTree, update, set, local, locked, held, tree };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  { id: "replacement" },
  { title: "Different subject" },
  { url: "https://react.dev/other" },
  { dateAdded: 99 },
])(
  "rejects edited or replaced evidence %o before a native write without another tree read",
  async (change) => {
    const { batch, second, getTree, update, set, locked } = fixture();
    // Simulate an intervening bookmark change at lock acquisition.
    locked.mockImplementationOnce(() => {
      Object.assign(second, change);
    });
    await expect(applyBatch(batch)).rejects.toMatchObject({ code: "stale" });
    expect(getTree).toHaveBeenCalledOnce();
    expect(update).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  },
);

it("rejects a membership swap with the same number of bookmarks in each folder", async () => {
  const { batch, first, second, a, b, update } = fixture();
  [first.parentId, second.parentId] = [b.id, a.id];
  [a.children, b.children] = [[second], [first]];
  await expect(applyBatch(batch)).rejects.toMatchObject({ code: "stale" });
  expect(update).not.toHaveBeenCalled();
});

it.each(["page", "folder"])(
  "rejects changed %s evidence on a keyword-only suggestion under the native lock",
  async (kind) => {
    const { batch, b, second, getTree, set, locked } = fixture();
    batch.edits = [];
    batch.keywords.set("a", "hooks");
    locked.mockImplementationOnce(() => {
      (kind === "page" ? second : b).title = "Renamed";
    });
    await expect(applyBatch(batch)).rejects.toMatchObject({ code: "stale" });
    expect(getTree).toHaveBeenCalledOnce();
    expect(set).not.toHaveBeenCalled();
  },
);

it.each([true, false])(
  "honors withdrawn consent before reading suggestion evidence (native %s)",
  async (native) => {
    const { batch, local, set, update, getTree } = fixture();
    if (!native) batch.edits = [];
    batch.keywords.set("a", "hooks");
    delete local[CONSENT_KEY];
    await expect(applyBatch(batch)).rejects.toMatchObject({ code: "stale" });
    expect(getTree).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  },
);

it("ignores sibling order, note edits and folder keywords when comparing native evidence", async () => {
  const { batch, a, bar, local } = fixture();
  batch.evidence.reverse();
  batch.evidence[0]!.note = "Local";
  batch.evidence[0]!.folderContext = "Edited";
  bar.children!.reverse();
  batch.keywords.set("a", "hooks");
  await applyBatch(batch);
  expect(a.title).toEqual("React");
  expect(local[BOOKMARK_DATA_KEYS.contexts]).toEqual([{ folderId: "a", context: "hooks" }]);
});

it("keeps a manual rename independent of unrelated bookmark text", async () => {
  const { batch, a, second } = fixture();
  second.title = "Changed";
  await applyBatch({ ...batch, evidence: undefined });
  expect(a.title).toBe("React");
});

it.each([true, false])(
  "catches consent removal during the final tree read (native %s)",
  async (native) => {
    const { batch, local, tree, getTree, set, update } = fixture();
    if (!native) batch.edits = [];
    batch.keywords.set("a", "hooks");
    getTree.mockImplementationOnce(async () => {
      delete local[CONSENT_KEY];
      return structuredClone(tree);
    });
    await expect(applyBatch(batch)).rejects.toMatchObject({ code: "stale" });
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  },
);

it("does not authorize later caller mutations or accept an empty evidence list as manual", async () => {
  const { batch, first, update } = fixture();
  const applying = applyBatch(batch);
  first.title = "New title";
  batch.evidence[0]!.title = first.title;
  await expect(applying).rejects.toMatchObject({ code: "stale" });
  await expect(applyBatch({ ...batch, evidence: [] })).rejects.toMatchObject({ code: "stale" });
  expect(update).not.toHaveBeenCalled();
});

it.each(["context", "source", "target", "managed"])(
  "refuses a singleton approval after a new %s restriction",
  async (change) => {
    const { batch, local, first, set, update } = fixture();
    if (change === "context")
      local[BOOKMARK_DATA_KEYS.contexts] = [{ folderId: "a", context: "User keywords" }];
    else if (change === "managed") first.unmodifiable = "managed";
    else
      local[BOOKMARK_DATA_KEYS.rules] = [
        {
          scope: "host",
          key: "example.test",
          folderName: change === "source" ? "Learning" : "React",
          hits: 1,
          misses: 0,
          lastUsed: 5,
          taught: true,
        },
      ];
    await expect(
      applyBatch({ ...batch, singletons: new Map([["a", "React"]]) }),
    ).rejects.toMatchObject({ code: "stale" });
    expect(update).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  },
);

it.each(["topic", "tag"])(
  "rejects a stale personal %s before an approved rename",
  async (field) => {
    const { batch, local, first, update } = fixture();
    const topics = [{ name: "UI frameworks", aliases: ["React"] }];
    local[BOOKMARK_DATA_KEYS.topics] = field === "topic" ? [] : topics;
    if (field === "tag")
      local[BOOKMARK_DATA_KEYS.tags] = [{ bookmarkId: first.id, url: first.url, tags: ["Later"] }];
    const personal = { topics, folders: new Set(["a"]) };
    await expect(applyBatch({ ...batch, personal })).rejects.toMatchObject({ code: "stale" });
    expect(update).not.toHaveBeenCalled();
  },
);

it("approves the reviewed personal signal when other folders' tags change", async () => {
  const { batch, local, second, update } = fixture();
  const topics = [{ name: "UI frameworks", aliases: ["React"] }];
  local[BOOKMARK_DATA_KEYS.topics] = topics;
  local[BOOKMARK_DATA_KEYS.tags] = [{ bookmarkId: second.id, url: second.url, tags: ["Later"] }];
  await applyBatch({ ...batch, personal: { topics, folders: new Set(["a"]) } });
  expect(update).toHaveBeenCalledTimes(1);
});

it.each([
  ["native", "topic"],
  ["native", "tag"],
  ["keywords", "topic"],
  ["keywords", "tag"],
  ["mixed", "topic"],
] as const)(
  "rechecks %s evidence when a %s changes during the last Chrome read",
  async (mode, field) => {
    const { batch, first, getTree, local, set, tree, update, a } = fixture();
    const topics = [{ name: "UI frameworks", aliases: ["React"] }];
    local[BOOKMARK_DATA_KEYS.topics] = topics;
    const personal = { topics, folders: new Set(["a"]) };
    if (mode !== "native") batch.keywords.set("a", "UI frameworks");
    if (mode === "keywords") batch.edits = [];
    // Native and keyword-only reviews each check the tree once. The context
    // store reads it again before saving, after any approved native edits.
    if (mode !== "native") getTree.mockImplementationOnce(async () => structuredClone(tree));
    getTree.mockImplementationOnce(async () => {
      if (field === "topic") local[BOOKMARK_DATA_KEYS.topics] = [];
      else
        local[BOOKMARK_DATA_KEYS.tags] = [
          { bookmarkId: first.id, url: first.url, tags: ["Later"] },
        ];
      return structuredClone(tree);
    });
    await expect(applyBatch({ ...batch, personal })).rejects.toMatchObject({ code: "stale" });
    expect(set).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(mode === "mixed" ? 2 : 0);
    expect(a.title).toBe("Learning");
  },
);

it("holds the reviewed topic and tag locks until each write finishes", async () => {
  const { batch, a, update, set, local, held } = fixture();
  const topics = [{ name: "UI frameworks", aliases: ["React"] }];
  local[BOOKMARK_DATA_KEYS.topics] = topics;
  const personal = { topics, folders: new Set(["a"]) };
  batch.keywords.set("a", "UI frameworks");
  const observed: boolean[] = [];
  const observe = () =>
    observed.push(held.has(COLLECTION_LOCKS.tags) && held.has(COLLECTION_LOCKS.topics));
  update.mockImplementationOnce(async (_, change) => {
    observe();
    return Object.assign(a, change);
  });
  set.mockImplementationOnce(async () => {
    observe();
  });
  await applyBatch({ ...batch, personal });
  expect(observed).toEqual([true, true]);
  expect(held.size).toBe(0);
});

it("freezes the reviewed tags when a caller mutates the original array", async () => {
  const { batch, local, first, update } = fixture();
  const tags = ["Original"];
  batch.evidence[0]!.tags = tags;
  const personal = { topics: [], folders: new Set(["a"]) };
  local[BOOKMARK_DATA_KEYS.tags] = [{ bookmarkId: first.id, url: first.url, tags }];
  const applying = applyBatch({ ...batch, personal });
  tags.push("Later");
  await expect(applying).rejects.toMatchObject({ code: "stale" });
  expect(update).not.toHaveBeenCalled();
});
