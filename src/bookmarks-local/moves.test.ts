import { afterEach, expect, it, vi } from "vitest";
import { getFilingRulesForRecovery } from "../lib/bookmarks/db";
import { getManagerData } from "../lib/bookmarks/manager";
import { fileBookmark, fileReviewSuggestion, keepMove, readPendingMove, undoMove } from "./moves";

function storage() {
  const data = new Map<string, unknown>();
  return {
    get: vi.fn(async (key: string) => ({ [key]: structuredClone(data.get(key)) })),
    set: vi.fn(async (values: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(values)) data.set(key, structuredClone(value));
    }),
    remove: vi.fn(async (key: string) => {
      data.delete(key);
    }),
  };
}

// Exercise the real projections, session schema, filing ledger, and Tidy.
async function library(syncDestination = false) {
  type Node = chrome.bookmarks.BookmarkTreeNode;
  const root: Node = { id: "0", title: "", syncing: false };
  const source: Node = { id: "1", title: "Bookmarks bar", parentId: "0", syncing: false };
  const other: Node = { id: "2", title: "Other", parentId: "0", syncing: syncDestination };
  const target: Node = { id: "3", title: "Tools", parentId: "2", syncing: syncDestination };
  const link: Node = {
    id: "4",
    title: "Webpack guide",
    url: "https://webpack.js.org/guides/",
    parentId: "1",
    index: 3,
    syncing: false,
  };
  const nodes = [root, source, other, target, link];
  const tree = (node: Node): Node => ({
    ...node,
    children: nodes.filter((child) => child.parentId === node.id).map(tree),
  });
  const move = vi.fn(async (id: string, destination: { parentId: string; index?: number }) => {
    const current = nodes.find((node) => node.id === id);
    if (!current) throw new Error("Missing bookmark");
    current.parentId = destination.parentId;
    current.index = destination.index ?? 0;
    return current;
  });
  const local = storage();
  const session = storage();
  vi.stubGlobal("chrome", {
    bookmarks: {
      getTree: async () => [tree(root)],
      get: async (id: string) => nodes.filter((node) => node.id === id),
      move,
    },
    storage: { local, session },
  });
  const { bookmarks, folders } = await getManagerData();
  const file = () =>
    fileBookmark(
      bookmarks[0]!,
      folders.find((folder) => folder.id === "3")!,
    );
  return { file, link, source, other, target, local, session, move, nodes };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("never files across Chrome's local and synced folders, even on a fresh preview", async () => {
  const { file, move } = await library(true);
  await expect(file()).rejects.toThrow();
  expect(move).not.toHaveBeenCalled();
  expect(await readPendingMove()).toBeNull();
});

it("retains Undo if the original folder has since become synced", async () => {
  const { file, source, move } = await library();
  await file();
  const saved = (await readPendingMove())!;
  source.syncing = true;
  await expect(undoMove(saved)).rejects.toThrow();
  expect(move).toHaveBeenCalledOnce();
  expect(await readPendingMove()).toEqual(saved);
});

it("files a reviewed link and undoes its learned rules and position after a fresh read", async () => {
  const { file, link } = await library();
  await file();
  expect(link.parentId).toBe("3");
  expect(await getFilingRulesForRecovery()).toContainEqual(
    expect.objectContaining({ folderName: "Tools", taught: true }),
  );
  const [undo, duplicateRead] = await Promise.all([readPendingMove(), readPendingMove()]);
  expect(undo?.entries[0]).toMatchObject({ bookmarkId: "4", parentId: "1", index: 3 });
  expect(duplicateRead).toEqual(undo);
  await undoMove(undo!);
  expect(link).toMatchObject({ parentId: "1", index: 3 });
  expect(await getFilingRulesForRecovery()).toEqual([]);
  expect(await readPendingMove()).toBeNull();
});

it("blocks overlapping and unresolved moves, then Keep preserves the new filing", async () => {
  const { file, link, move } = await library();
  const first = file();
  await expect(file()).rejects.toThrow("still finishing");
  await first;
  await expect(file()).rejects.toThrow("awaiting review");
  const saved = await readPendingMove();
  await keepMove(saved!);
  expect(await readPendingMove()).toBeNull();
  await expect(undoMove(saved!)).rejects.toThrow("changed");
  expect(link.parentId).toBe("3");
  expect(move).toHaveBeenCalledOnce();
  expect((await getFilingRulesForRecovery()).length).toBeGreaterThan(0);
});

it("refuses both stale banner actions after a different tab resolves and files again", async () => {
  const { file, link } = await library();
  // The timestamp alone cannot identify a journal in a coarse browser clock.
  vi.spyOn(Date, "now").mockReturnValue(Date.now());
  await file();
  const prior = (await readPendingMove())!;
  await undoMove(prior);
  link.index = 4;
  await file();
  const later = await readPendingMove();
  await expect(keepMove(prior)).rejects.toThrow("changed");
  await expect(undoMove(prior)).rejects.toThrow("changed");
  expect(await readPendingMove()).toEqual(later);
  expect(link.parentId).toBe("3");
});

it.each([
  ["link", { title: "Renamed" }],
  ["link", { url: "https://webpack.js.org/" }],
  ["link", { parentId: "2" }],
  ["target", { syncing: true }],
  ["other", { title: "Different ancestor" }],
  ["other", { folderType: "managed" }],
  ["source", { unmodifiable: "managed" }],
] as const)("rejects changes to %s %o after preview", async (field, change) => {
  const fixture = await library();
  Object.assign(fixture[field], change);
  await expect(fixture.file()).rejects.toThrow();
  expect(fixture.move).not.toHaveBeenCalled();
  expect(await readPendingMove()).toBeNull();
  expect(await getFilingRulesForRecovery()).toEqual([]);
});

it("fails closed on unavailable recovery and retains a journal on a later learning failure", async () => {
  const { file, link, local, session, move } = await library();
  session.set.mockRejectedValueOnce(new Error("Session unavailable"));
  await expect(file()).rejects.toThrow();
  expect(move).not.toHaveBeenCalled();
  local.set.mockRejectedValueOnce(new Error("Quota exceeded"));
  await expect(file()).rejects.toThrow("Quota exceeded");
  expect(link.parentId).toBe("3");
  await undoMove((await readPendingMove())!);
  expect(link.parentId).toBe("1");
  expect(await readPendingMove()).toBeNull();
});

it("preserves a manual change and retries failed native undo without losing recovery", async () => {
  const { file, source, link, move } = await library();
  await file();
  const undo = (await readPendingMove())!;
  source.folderType = "managed";
  await expect(undoMove(undo)).rejects.toThrow();
  delete source.folderType;
  link.parentId = "2";
  await expect(undoMove(undo)).rejects.toThrow();
  expect(move).toHaveBeenCalledOnce();
  link.parentId = "3";
  move.mockRejectedValueOnce(new Error("Busy"));
  await expect(undoMove(undo)).rejects.toThrow();
  expect(await readPendingMove()).toEqual(undo);
  await undoMove(undo);
  expect(link.parentId).toBe("1");
  expect(await readPendingMove()).toBeNull();
});

async function reviewFixture(nested = false) {
  const fixture = await library();
  const { link, nodes, other } = fixture;
  const source = { id: "5", parentId: other.id, title: "Articles", syncing: false };
  const child = { id: "6", parentId: source.id, title: "Archive", syncing: false };
  const second = {
    ...link,
    id: "7",
    title: "Other article",
    url: "https://articles.test/second",
    parentId: nested ? child.id : source.id,
  };
  link.parentId = source.id;
  nodes.push(source, second);
  if (nested) nodes.push(child);
  const { bookmarks, folders } = await getManagerData();
  const bookmark = bookmarks.find((item) => item.id === link.id)!;
  const destination = folders.find((folder) => folder.id === fixture.target.id)!;
  return { ...fixture, bookmark, destination, second, folders, child };
}

it.each([false, true])(
  "refuses a filing proposal if its only other page moved after review (nested %s)",
  async (nested) => {
    const { bookmark, destination, second, other, move, session, local } =
      await reviewFixture(nested);
    second.parentId = other.id;
    await expect(fileReviewSuggestion(bookmark, destination)).rejects.toThrow();
    expect(move).not.toHaveBeenCalled();
    expect(session.set).not.toHaveBeenCalled();
    expect(local.set).not.toHaveBeenCalled();
    expect(await readPendingMove()).toBeNull();
    expect(await getFilingRulesForRecovery()).toEqual([]);
  },
);

it("counts a remaining descendant and ignores unrelated changes when approving a filing proposal", async () => {
  const { bookmark, destination, link, nodes } = await reviewFixture(true);
  nodes.push({ ...link, id: "8", parentId: "2", title: "Unrelated" });
  const receipt = await fileReviewSuggestion(bookmark, destination);
  expect(link.parentId).toBe(destination.id);
  await undoMove(receipt);
  expect(link.parentId).toBe(bookmark.parentId);
});

it("allows a filing proposal that keeps the last bookmark inside the source subtree", async () => {
  const { bookmark, second, other, link, folders, child } = await reviewFixture(true);
  second.parentId = other.id;
  await fileReviewSuggestion(
    bookmark,
    folders.find((folder) => folder.id === child.id)!,
  );
  expect(link.parentId).toBe(child.id);
});

it("allows filing a lone bookmark directly out of a permanent root", async () => {
  const { link, target } = await library();
  const { bookmarks, folders } = await getManagerData();
  await fileReviewSuggestion(
    bookmarks[0]!,
    folders.find((folder) => folder.id === target.id)!,
  );
  expect(link.parentId).toBe(target.id);
});

it("keeps explicit moves available when only the reviewed bookmark remains", async () => {
  const { bookmark, destination, second, link, other } = await reviewFixture();
  second.parentId = other.id;
  await fileBookmark(bookmark, destination);
  expect(link.parentId).toBe(destination.id);
});
