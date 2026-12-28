import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadLibrary } from "../../bookmarks-local/library-data";
import { BOOKMARK_DATA_KEYS } from "./data-keys";
import { saveContexts } from "./folder-context";
import { MAX_CONTEXT_CHARS } from "./folder-limits";
import { setBookmarkKnowledge } from "./knowledge";
import { searchBookmarks } from "./search";

vi.unmock("./private-collections");
const key = vi.hoisted(() => vi.fn<() => Promise<CryptoKey>>());
vi.mock("./private-key", () => ({ collectionKey: key }));

beforeEach(async () => {
  key.mockResolvedValue(
    await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]),
  );
});
afterEach(() => vi.unstubAllGlobals());

const contexts = (values: Record<string, string> = {}) => new Map(Object.entries(values));
const saved = async () => (await loadLibrary()).contexts;

function fixture() {
  const values: Record<string, unknown> = {};
  const set = vi.fn(async (entries: Record<string, unknown>) => {
    Object.assign(values, structuredClone(entries));
  });
  const get = async (name: string) => ({ [name]: structuredClone(values[name]) });
  const remove = async (name: string) => {
    delete values[name];
  };
  const child = { id: "child", syncing: false, parentId: "first", title: "Reading" };
  const url = "https://example.test/page";
  const rows: chrome.bookmarks.BookmarkTreeNode[] = [
    { id: "bar", syncing: false, parentId: "0", title: "Bar" },
    { id: "first", syncing: false, parentId: "bar", title: "Collection" },
    { id: "second", syncing: false, parentId: "bar", title: "Collection" },
    child,
    { id: "page", syncing: false, parentId: child.id, title: "Guide", url },
    {
      id: "other",
      syncing: false,
      parentId: "second",
      title: "Guide",
      url: "https://example.test/other",
    },
  ];
  function tree(node: chrome.bookmarks.BookmarkTreeNode): chrome.bookmarks.BookmarkTreeNode {
    return { ...node, children: rows.filter((row) => row.parentId === node.id).map(tree) };
  }
  const getTree = async () => [tree({ id: "0", syncing: false, title: "" })];
  vi.stubGlobal("chrome", { storage: { local: { get, set, remove } }, bookmarks: { getTree } });
  const tails = new Map<string, Promise<unknown>>();
  const request = vi.fn((name: string, run: () => Promise<unknown>) => {
    const next = (tails.get(name) ?? Promise.resolve()).then(run);
    tails.set(
      name,
      next.catch(() => undefined),
    );
    return next;
  });
  vi.stubGlobal("navigator", { locks: { request } });
  return { rows, child, set, values, url, request };
}

it("keeps descriptions encrypted and matches them by folder ID across renames and moves", async () => {
  const { values, child } = fixture();
  const direct = contexts({ first: "Ecology", second: "Minerals", child: "旅行" });
  await saveContexts(contexts(), direct);
  expect(values[BOOKMARK_DATA_KEYS.contexts]).toMatchObject({
    version: 1,
    ciphertext: expect.any(String),
  });
  expect(JSON.stringify(values)).not.toMatch(/Ecology|Minerals|旅行/);
  const find = async (term: string) =>
    searchBookmarks((await loadLibrary()).bookmarks, term).map(({ bm }) => bm.id);
  expect(await find("ecology")).toEqual(["page"]);
  expect(await find("minerals")).toEqual(["other"]);
  expect(await find("ecology 旅行 guide")).toEqual(["page"]);
  child.title = "References";
  child.parentId = "second";
  expect(await saved()).toEqual(direct);
  expect(await find("ecology")).toEqual([]);
  expect(await find("minerals 旅行")).toEqual(["page"]);
});

it("clears only the direct context with whitespace and never creates a bookmark note", async () => {
  const { url } = fixture();
  await saveContexts(contexts(), contexts({ first: " Parent ", child: "Child" }));
  const before = await loadLibrary();
  expect(before.contexts.get("first")).toBe("Parent");
  expect(before.bookmarks.filter((bm) => bm.note)).toEqual([]);
  await setBookmarkKnowledge("page", url, "Only my note");
  await saveContexts(before.contexts, contexts({ child: "  \n " }));
  const after = await loadLibrary();
  expect(after.contexts).toEqual(contexts({ first: "Parent" }));
  expect(after.bookmarks.find((bm) => bm.id === "page")).toMatchObject({
    folderContext: "Parent",
    note: "Only my note",
  });
  expect(searchBookmarks(after.bookmarks, "child")).toEqual([]);
});

it("merges disjoint tab edits but rejects a stale batch without changing its other rows", async () => {
  const { request } = fixture();
  await Promise.all([
    saveContexts(contexts(), contexts({ first: "A" })),
    saveContexts(contexts(), contexts({ second: "B" })),
  ]);
  expect(request.mock.calls.map(([name]) => name)).toEqual([
    "foldsby-folder-contexts",
    "foldsby-folder-contexts",
  ]);
  const previous = await saved();
  expect(previous).toEqual(contexts({ first: "A", second: "B" }));
  await saveContexts(previous, contexts({ second: "updated" }));
  await expect(saveContexts(previous, contexts({ first: "wrong", second: "" }))).rejects.toThrow(
    /changed/,
  );
  expect(await saved()).toEqual(contexts({ first: "A", second: "updated" }));
});

it("rejects missing folders and hides deleted contexts before pruning them on the next save", async () => {
  const { rows, child, set } = fixture();
  const original = contexts({ child: "Orphan" });
  await saveContexts(contexts(), original);
  rows.splice(rows.indexOf(child), 1);
  expect(await saved()).toEqual(contexts());
  await expect(
    saveContexts(original, contexts({ first: "unsaved", child: "bad" })),
  ).rejects.toThrow(/missing/);
  await expect(saveContexts(contexts(), contexts({ other: "bookmark" }))).rejects.toThrow(
    /missing/,
  );
  expect(set).toHaveBeenCalledOnce();
  await saveContexts(contexts(), contexts({ first: "New" }));
  rows.push(child);
  expect(await saved()).toEqual(contexts({ first: "New" }));
});

it("validates every change and preserves previous values after a failed write or decryption", async () => {
  const { set, values } = fixture();
  const original = contexts({ child: "a".repeat(MAX_CONTEXT_CHARS) });
  await saveContexts(contexts(), original);
  await expect(
    saveContexts(original, contexts({ child: "a".repeat(MAX_CONTEXT_CHARS + 1) })),
  ).rejects.toThrow();
  set.mockRejectedValueOnce(new Error("Quota"));
  await expect(saveContexts(original, contexts({ child: "b" }))).rejects.toThrow("Quota");
  expect(await saved()).toEqual(original);
  const sealed = structuredClone(values);
  key.mockRejectedValueOnce(new Error("Missing key"));
  await expect(saveContexts(original, contexts({ child: "" }))).rejects.toThrow("Missing key");
  expect(values).toEqual(sealed);
  expect(set).toHaveBeenCalledTimes(2);
});
