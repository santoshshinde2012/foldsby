import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BOOKMARK_DATA_KEYS as keys } from "./data-keys";
import {
  BookmarkStoreReadError,
  getFilingRulesForRecovery,
  learnedFolderNames,
  learnFiling,
} from "./db";
import { getBookmarkKnowledgeReview, setBookmarkKnowledge } from "./knowledge";

vi.unmock("./private-collections");
const loadKey = vi.hoisted(() => vi.fn<(create: boolean) => Promise<CryptoKey>>());
vi.mock("./private-key", () => ({ collectionKey: loadKey }));

beforeEach(async () => {
  loadKey
    .mockReset()
    .mockResolvedValue(
      await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
        "encrypt",
        "decrypt",
      ]),
    );
});

const note = { bookmarkId: "17", url: "https://docs.example/notes", note: "私のノート 🗂" };
const rule = {
  scope: "host" as const,
  key: "docs.example",
  folderName: "Private study",
  hits: 1,
  misses: 0,
  lastUsed: 123,
  taught: true,
};
const teach = () => learnFiling([rule], rule.folderName, rule.lastUsed, true);
const notes = () => getBookmarkKnowledgeReview([]);

function storage() {
  const values: Record<string, unknown> = {};
  const set = vi.fn(async (changes: Record<string, unknown>) => {
    Object.assign(values, structuredClone(changes));
  });
  const get = async (key: string) => ({ [key]: structuredClone(values[key]) });
  const remove = vi.fn(async (key: string) => {
    delete values[key];
  });
  const getTree = async () => [
    {
      id: "0",
      title: "",
      children: [
        {
          id: "1",
          title: "Bar",
          parentId: "0",
          children: [{ id: note.bookmarkId, url: note.url, title: "Docs", parentId: "1" }],
        },
      ],
    },
  ];
  vi.stubGlobal("chrome", { storage: { local: { set, get, remove } }, bookmarks: { getTree } });
  return { values, set, remove };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("never writes plain notes or rules, and can still read and remove a note", async () => {
  const { values, set } = storage();
  await setBookmarkKnowledge(note.bookmarkId, note.url, note.note);
  await teach();
  expect(JSON.stringify(set.mock.calls)).not.toMatch(/docs\.example|私のノート|Private study/);
  expect(await getFilingRulesForRecovery()).toEqual([rule]);
  expect(await notes()).toEqual([{ ...note, status: "deleted" }]);
  await setBookmarkKnowledge(note.bookmarkId, note.url, note.note);
  await setBookmarkKnowledge(note.bookmarkId, note.url, null, note.note);
  expect(await notes()).toEqual([]);
  expect(values[keys.knowledge]).toBeUndefined();
});

it("migrates both legacy collections exactly once without losing rows on concurrent reads", async () => {
  const { values, set } = storage();
  values[keys.rules] = [rule];
  values[keys.knowledge] = [note];
  const reads = await Promise.all([
    notes(),
    notes(),
    getFilingRulesForRecovery(),
    getFilingRulesForRecovery(),
  ]);
  expect(reads).toEqual([
    [{ ...note, status: "deleted" }],
    [{ ...note, status: "deleted" }],
    [rule],
    [rule],
  ]);
  expect(set).toHaveBeenCalled();
  expect(JSON.stringify(values)).not.toContain("docs.example");
  expect(values[keys.knowledge]).toBeUndefined();
});

it("preserves the original data on failed migration, and retries on a later read", async () => {
  const { values, set } = storage();
  values[keys.rules] = [rule];
  set.mockRejectedValueOnce(new Error("Quota"));
  await expect(getFilingRulesForRecovery()).rejects.toBeInstanceOf(BookmarkStoreReadError);
  expect(values[keys.rules]).toEqual([rule]);
  expect(await getFilingRulesForRecovery()).toEqual([rule]);
  expect(values[keys.rules]).toMatchObject({ version: 1 });
});

it("will not overwrite an unexpected envelope or malformed legacy data", async () => {
  const { values, set } = storage();
  values[keys.rules] = [rule, { key: "incomplete" }];
  await expect(teach()).rejects.toBeInstanceOf(BookmarkStoreReadError);
  values[keys.rules] = { version: 2, ciphertext: "unknown" };
  await expect(teach()).rejects.toBeInstanceOf(BookmarkStoreReadError);
  values[keys.knowledge] = [note, note];
  await expect(notes()).rejects.toMatchObject({ code: "storage" });
  expect(set).not.toHaveBeenCalled();
});

it("refuses a ciphertext moved to a different field even when both arrays are empty", async () => {
  const { values, set } = storage();
  values[keys.knowledge] = [];
  await notes();
  const sealedNotes = await new Promise<unknown>((resolve, reject) => {
    const open = indexedDB.open("foldsby-private-collections", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("collections").objectStore("collections").get(keys.knowledge);
      read.onerror = () => reject(read.error);
      read.onsuccess = () => {
        db.close();
        resolve(read.result);
      };
    };
  });
  values[keys.rules] = sealedNotes;
  await expect(teach()).rejects.toBeInstanceOf(BookmarkStoreReadError);
  expect(set).toHaveBeenCalledOnce();
});

it("cannot replace unreadable ciphertext or recreate a key on a read", async () => {
  const { values, set } = storage();
  await teach();
  const original = structuredClone(values[keys.rules]);
  loadKey.mockRejectedValueOnce(new Error("Unavailable key"));
  await expect(teach()).rejects.toBeInstanceOf(BookmarkStoreReadError);
  expect(loadKey).toHaveBeenLastCalledWith(false);
  expect(values[keys.rules]).toEqual(original);
  const sealed = values[keys.rules] as { ciphertext: string };
  sealed.ciphertext = (sealed.ciphertext.startsWith("A") ? "B" : "A") + sealed.ciphertext.slice(1);
  await expect(teach()).rejects.toBeInstanceOf(BookmarkStoreReadError);
  expect(set).toHaveBeenCalledOnce();
});

it("aborts when a new key cannot be persisted, never falling back to plain rows", async () => {
  const { set } = storage();
  loadKey.mockRejectedValueOnce(new Error("Key store unavailable"));
  await expect(setBookmarkKnowledge(note.bookmarkId, note.url, note.note)).rejects.toThrow();
  expect(set).not.toHaveBeenCalled();
});

it("reads live filing destinations for cleanup without migrating the ledger, including on error", async () => {
  const { values, set } = storage();
  values[keys.rules] = [rule, { ...rule, key: "retired.example", folderName: "Old", misses: 50 }];
  expect(await learnedFolderNames()).toEqual(["Private study"]);
  values[keys.rules] = [{}];
  await expect(learnedFolderNames()).rejects.toThrow();
  expect(set).not.toHaveBeenCalled();
  expect(loadKey).not.toHaveBeenCalled();
});
