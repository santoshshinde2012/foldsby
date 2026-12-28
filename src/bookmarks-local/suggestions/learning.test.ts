import { afterEach, expect, it, vi } from "vitest";
import { getFilingRulesForRecovery } from "../../lib/bookmarks/db";
import { getManagerData } from "../../lib/bookmarks/manager";
import { withBookmarkOperation } from "../../lib/bookmarks/operation-lock";
import { deriveBookmarkContext, matchFilingMemory } from "../../shared/bookmarks";
import { fileBookmark, readPendingMove, undoMove } from "../moves";
import { eligibleDestination, eligibleSaveUrl, suggestionTitle } from "./eligibility";
import { learnChoice, missChoice } from "./learning";

function area() {
  const data = new Map<string, unknown>();
  return {
    get: vi.fn(async (key: string) => ({ [key]: structuredClone(data.get(key)) })),
    set: vi.fn(async (rows: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(rows)) data.set(key, structuredClone(value));
    }),
    remove: async (key: string) => {
      data.delete(key);
    },
  };
}

async function fixture(url = "https://webpack.js.org/guides/intro?secret=hidden#private") {
  type Node = chrome.bookmarks.BookmarkTreeNode;
  const source: Node = { id: "1", parentId: "0", title: "Bar", syncing: false };
  const other: Node = { id: "2", parentId: "0", title: "Other", syncing: false };
  const folder: Node = { id: "3", parentId: "2", title: "Tools", syncing: false };
  const link: Node = {
    id: "4",
    parentId: "1",
    title: "Guide https://host.test/?doNotStore",
    dateAdded: 100,
    url,
    syncing: false,
  };
  const local = area();
  const session = area();
  const nodes = [source, other, folder, link];
  const tree = (node: Node): Node => ({
    ...node,
    children: nodes.filter((child) => child.parentId === node.id).map(tree),
  });
  vi.stubGlobal("chrome", {
    storage: { local, session },
    bookmarks: {
      getTree: async () => [tree({ id: "0", title: "", syncing: false })],
      get: async (id: string) => nodes.filter((node) => node.id === id),
      move: async (_id: string, destination: { parentId: string }) => {
        link.parentId = destination.parentId;
      },
    },
  });
  const { bookmarks, folders } = await getManagerData();
  const before = bookmarks[0]!;
  const target = folders.find((item) => item.id === folder.id)!;
  return { source, other, folder, link, before, target, local, session };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("bounds URL and title inputs and rejects anonymous or invalid destination names", async () => {
  const { target } = await fixture();
  const url = "https://example.org/".padEnd(2048, "x");
  expect(eligibleSaveUrl(url)).toBe(true);
  expect(eligibleSaveUrl(url + "x")).toBe(false);
  expect(suggestionTitle("x".repeat(300))).toHaveLength(256);
  expect(suggestionTitle("Guide https://example.org/secret")).toBe("Guide");
  expect(eligibleDestination({ ...target, name: " " })).toBe(false);
  expect(eligibleDestination({ ...target, name: "x".repeat(500) })).toBe(false);
  expect(eligibleDestination({ ...target, untitled: true })).toBe(false);
});

it("learns an explicit correction after Ctrl+D using the real local filing ledger", async () => {
  const { link, before, target } = await fixture();
  link.parentId = target.id;
  await expect(learnChoice(before, target)).resolves.toBe(true);
  const rules = await getFilingRulesForRecovery();
  const next = deriveBookmarkContext("More", "https://webpack.js.org/guides/chunks");
  expect(matchFilingMemory(next, rules)?.rule).toMatchObject({
    scope: "hostPath",
    folderName: "Tools",
    hits: 1,
    taught: true,
  });
  expect(JSON.stringify(rules)).not.toMatch(/doNotStore|secret|hidden|private/i);
});

it("records a miss when the user rejects a suggested folder", async () => {
  const { link, before, target } = await fixture();
  link.parentId = target.id;
  await expect(learnChoice(before, target)).resolves.toBe(true);
  await missChoice(before, target.name);
  const rules = await getFilingRulesForRecovery();
  expect(rules.some((rule) => rule.folderName === "Tools" && rule.misses === 1)).toBe(true);
});

it("learns explicit Keep in an existing folder but never teaches a permanent root", async () => {
  const { link, before, target, local } = await fixture();
  const root = (await getManagerData()).folders.find((folder) => folder.id === before.parentId)!;
  await expect(learnChoice(before, root)).resolves.toBe(false);
  expect(local.set).not.toHaveBeenCalled();
  link.parentId = target.id;
  const current = (await getManagerData()).bookmarks[0]!;
  await expect(learnChoice(current, target)).resolves.toBe(true);
  expect(local.set).toHaveBeenCalledOnce();
});

it.each([
  "file:///private/secrets",
  "chrome://settings",
  "https://intranet/",
  "https://127.0.0.1/path",
  "http://printer.local/",
  "https://user:password@docs.example/",
  "malformed",
])("does not learn from %s", async (url) => {
  const { link, before, target, local } = await fixture(url);
  link.parentId = target.id;
  await expect(learnChoice(before, target)).resolves.toBe(false);
  expect(local.set).not.toHaveBeenCalled();
});

it.each([
  ["link", { title: "Edited" }],
  ["link", { url: "https://os.example" }],
  ["link", { parentId: "1" }],
  ["link", { dateAdded: 200 }],
  ["link", { unmodifiable: "managed" }],
  ["folder", { title: "Renamed" }],
  ["folder", { parentId: "1" }],
  ["other", { folderType: "managed" }],
  ["source", { syncing: true }],
  ["source", { unmodifiable: "managed" }],
] as const)("skips a stale or ineligible %s %o", async (field, change) => {
  const fixtureState = await fixture();
  const { link, before, target, local } = fixtureState;
  link.parentId = target.id;
  Object.assign(fixtureState[field], change);
  await expect(learnChoice(before, target)).resolves.toBe(false);
  expect(local.set).not.toHaveBeenCalled();
});

it("ignores an Undo echo queued past the suppression deadline", async () => {
  vi.useFakeTimers();
  const { link, target } = await fixture();
  // Start in a user folder, so an erroneous Undo echo could teach it.
  const current = async () => (await getManagerData()).bookmarks[0]!;
  link.parentId = target.id;
  const start = await current();
  const source = (await getManagerData()).folders.find((item) => item.id === "1")!;
  await fileBookmark(start, source);
  const saved = (await readPendingMove())!;
  vi.advanceTimersByTime(3_000);
  const filed = await current();
  await undoMove(saved);
  const observedAt = Date.now();
  vi.advanceTimersByTime(3_000);
  await expect(learnChoice(filed, target, observedAt)).resolves.toBe(false);
  expect(await getFilingRulesForRecovery()).toEqual([]);
  await expect(learnChoice(filed, target)).resolves.toBe(true);
});

it("does not double-teach Apply while its journal remains pending", async () => {
  vi.useFakeTimers();
  const { before, target } = await fixture();
  await fileBookmark(before, target);
  const taught = await getFilingRulesForRecovery();
  vi.advanceTimersByTime(3_000);
  await expect(learnChoice(before, target)).resolves.toBe(false);
  expect(await getFilingRulesForRecovery()).toEqual(taught);
});

it("refuses to guess through lock contention or an unavailable or corrupt session", async () => {
  const { link, before, target, local, session } = await fixture();
  link.parentId = target.id;
  await withBookmarkOperation(async () => {
    await expect(learnChoice(before, target)).rejects.toThrow("still finishing");
  });
  session.get.mockRejectedValueOnce(new Error("Unreadable suppression"));
  await expect(learnChoice(before, target)).rejects.toThrow("Unreadable suppression");
  session.get.mockImplementationOnce(async (key) => ({ [key]: { value: true, expiresAt: "?" } }));
  await expect(learnChoice(before, target)).rejects.toThrow();
  expect(local.set).not.toHaveBeenCalled();
  local.set.mockRejectedValueOnce(new Error("No space"));
  await expect(learnChoice(before, target)).rejects.toThrow("No space");
});
