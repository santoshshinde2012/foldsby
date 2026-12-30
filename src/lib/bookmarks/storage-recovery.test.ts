import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { exportBackup, importBackup, previewBackup, type BookmarkBackup } from "./backup";
import { BOOKMARK_DATA_KEYS as keys, COLLECTION_LOCKS } from "./data-keys";
import { localCollectionStore } from "./local-collection-store";
import { readCollection } from "./private-collections";
import { readPageMetadata, savePageMetadata } from "./page-metadata";
import { idbCollectionStore } from "./idb-collection-store";
import { getBookmarkKnowledgeReview, setBookmarkKnowledge } from "./knowledge";
import { readBookmarkTags, setBookmarkTags } from "./tags";
import { readTopics, saveTopics, TopicConflictError } from "./topic-store";
import { loadLibrary } from "../../bookmarks-local/library-data";
import { deleteReviewed } from "../../bookmarks-local/deletion";
import { undoDeletedDuplicate } from "../../bookmarks-local/duplicate-undo";

// Use the shipping encryption/storage logic, with the repo's in-memory IDB and
// synthetic Chrome data only. No bookmarks or user profile are opened.
vi.unmock("./private-collections");

const a = { id: "11", url: "https://example.test/a", title: "One", parentId: "1" };
const b = { id: "12", url: "https://example.test/b", title: "Two", parentId: "1" };
const local = new Map<string, unknown>();
const locked = new Set<string>();
beforeEach(() => {
  local.clear();
  locked.clear();
  vi.stubGlobal("navigator", {
    locks: {
      request: async (name: string, optionsOrFn: unknown, cb?: (lock: object) => unknown) => {
        const run = typeof optionsOrFn === "function" ? optionsOrFn : cb!;
        if (locked.has(name)) throw new Error("Nested lock request");
        locked.add(name);
        try {
          return await run({ name });
        } finally {
          locked.delete(name);
        }
      },
    },
  });
  vi.stubGlobal("chrome", {
    bookmarks: {
      getTree: async () => [
        {
          id: "0",
          title: "",
          children: [{ id: "1", title: "Other bookmarks", parentId: "0", children: [a, b] }],
        },
      ],
    },
    storage: {
      local: {
        get: async (key: string) =>
          local.has(key) ? { [key]: structuredClone(local.get(key)) } : {},
        set: async (rows: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(rows)) local.set(key, structuredClone(value));
        },
        remove: async (key: string) => {
          local.delete(key);
        },
      },
    },
  });
});
afterEach(() => {
  expect(locked.size).toBe(0);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Abort just the next collections read. Subsequent IDB calls, including any
// write that follows, use the real adapter and the same memory database.
async function abortNextRead() {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("foldsby-private-collections", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  const transaction = db.transaction.bind(db);
  const read = vi.spyOn(db, "transaction").mockImplementationOnce((stores, mode, options) => {
    const tx = transaction(stores, mode, options);
    queueMicrotask(() => tx.abort());
    return tx;
  });
  const connection = vi.spyOn(indexedDB, "open").mockImplementationOnce(() => {
    const req = { result: db } as IDBOpenDBRequest;
    queueMicrotask(() => req.onsuccess?.call(req, new Event("success")));
    return req;
  });
  return () => {
    expect(connection.mock.calls[0]?.[0]).toBe("foldsby-private-collections");
    expect(read.mock.calls[0]?.[1]).toBe("readonly");
  };
}
it("preserves existing encrypted tags if a single IndexedDB read aborts", async () => {
  await setBookmarkTags(a.id, a.url, ["original"]);
  const before = await readBookmarkTags();
  expect(before).toEqual([{ bookmarkId: a.id, url: a.url, tags: ["original"] }]);
  expect(local.has(keys.tags)).toBe(false);
  const verifyAbort = await abortNextRead();
  await expect(setBookmarkTags(b.id, b.url, ["new"])).rejects.toMatchObject({ code: "storage" });
  verifyAbort();
  expect(await readBookmarkTags()).toEqual(before);
});

it("preserves existing encrypted notes if a single IndexedDB read aborts", async () => {
  await setBookmarkKnowledge(a.id, a.url, "original", null);
  const before = await getBookmarkKnowledgeReview();
  expect(before[0]?.note).toBe("original");
  expect(local.has(keys.knowledge)).toBe(false);
  const verifyAbort = await abortNextRead();
  await expect(setBookmarkKnowledge(b.id, b.url, "new", null)).rejects.toMatchObject({
    code: "storage",
  });
  verifyAbort();
  expect(await getBookmarkKnowledgeReview()).toEqual(before);
});

it("migrates an actual encrypted legacy envelope on first successful read", async () => {
  await setBookmarkKnowledge(a.id, a.url, "original", null);
  const envelope = await idbCollectionStore.read(keys.knowledge);
  expect(envelope).toMatchObject({ version: 1, ciphertext: expect.any(String) });
  await idbCollectionStore.remove(keys.knowledge);
  local.set(keys.knowledge, envelope);
  expect((await getBookmarkKnowledgeReview())[0]?.note).toBe("original");
  expect(local.has(keys.knowledge)).toBe(false);
  expect(await idbCollectionStore.read(keys.knowledge)).toEqual(envelope);
});

it("rejects a malformed note URL before replacing a healthy library", async () => {
  await setBookmarkKnowledge(a.id, a.url, "original", null);
  const backup = await exportBackup();
  expect((await loadLibrary()).bookmarks[0]?.note).toBe("original");
  backup.notes[0]!.url = "not-a-url";
  await expect(importBackup(backup)).rejects.toThrow();
  expect((await loadLibrary()).bookmarks[0]?.note).toBe("original");
  expect((await exportBackup()).notes[0]?.note).toBe("original");
});

const metadata = { description: "blue", ogDescription: "", keywords: "" };

it("does not fall back to a stale legacy value after an aborted metadata read", async () => {
  await savePageMetadata(a.id, a.url, metadata, 1);
  const before = await readPageMetadata();
  local.set(keys.metadata, []);
  const verifyAbort = await abortNextRead();
  await expect(savePageMetadata(b.id, b.url, metadata, 2)).rejects.toMatchObject({
    code: "storage",
  });
  verifyAbort();
  expect(await readPageMetadata()).toEqual(before);
  expect(local.get(keys.metadata)).toEqual([]);
});

it("refuses to replace a legacy collection after a failed local read", async () => {
  const before = [{ bookmarkId: a.id, url: a.url, tags: ["original"] }];
  local.set(keys.tags, before);
  vi.spyOn(localCollectionStore, "read").mockRejectedValueOnce(
    new Error("Local storage unavailable"),
  );
  await expect(setBookmarkTags(b.id, b.url, ["new"])).rejects.toMatchObject({ code: "storage" });
  expect(await idbCollectionStore.read(keys.tags)).toBeUndefined();
  expect(local.get(keys.tags)).toEqual(before);
  expect(await readBookmarkTags()).toEqual(before);
});

it("leaves encrypted legacy data intact during preview, validation failure and migration failure", async () => {
  await setBookmarkTags(a.id, a.url, ["original"]);
  const envelope = await idbCollectionStore.read(keys.tags);
  await idbCollectionStore.remove(keys.tags);
  local.set(keys.tags, envelope);
  const preview = await readCollection(keys.tags, (value) => (Array.isArray(value) ? value : []), {
    migrate: false,
  });
  expect(preview).toHaveLength(1);
  expect(await idbCollectionStore.read(keys.tags)).toBeUndefined();
  await expect(
    readCollection(keys.tags, () => {
      throw new Error("Invalid rows");
    }),
  ).rejects.toThrow("Invalid rows");
  expect(await idbCollectionStore.read(keys.tags)).toBeUndefined();
  vi.spyOn(idbCollectionStore, "write").mockRejectedValueOnce(new Error("Quota"));
  await expect(readBookmarkTags()).rejects.toMatchObject({ code: "storage" });
  expect(local.get(keys.tags)).toEqual(envelope);
  expect(await idbCollectionStore.read(keys.tags)).toBeUndefined();
  expect(await readBookmarkTags()).toEqual([{ bookmarkId: a.id, url: a.url, tags: ["original"] }]);
  expect(local.has(keys.tags)).toBe(false);
});

const topics = [
  { name: "Engineering", aliases: ["Development"] },
  { name: "TypeScript", aliases: ["TS"], parent: "Engineering" },
];

it("stores only encrypted topic data while holding the topic writer lock", async () => {
  expect(await readTopics()).toEqual([]);
  const write = localCollectionStore.write.bind(localCollectionStore);
  vi.spyOn(localCollectionStore, "write").mockImplementationOnce((key, rows) => {
    expect(locked.has(COLLECTION_LOCKS.topics)).toBe(true);
    return write(key, rows);
  });
  await saveTopics([], topics);
  expect(local.get(keys.topics)).toMatchObject({ version: 1, ciphertext: expect.any(String) });
  expect(JSON.stringify([...local.values()])).not.toMatch(/TypeScript|Engineering|Development/);
  expect(await readTopics()).toEqual(topics);
  expect(await exportBackup(1)).toMatchObject({ topics });
});

it("does not overwrite concurrent edits, invalid graphs or unreadable topics", async () => {
  await saveTopics([], topics);
  const before = structuredClone(local);
  await expect(saveTopics([], [])).rejects.toBeInstanceOf(TopicConflictError);
  await expect(saveTopics(topics, [topics[1]!])).rejects.toThrow();
  expect(local).toEqual(before);
  for (const bad of [[topics[1]], { version: 1, ciphertext: "unreadable" }]) {
    local.set(keys.topics, bad);
    await expect(readTopics()).rejects.toThrow();
    await expect(exportBackup()).rejects.toThrow();
    await expect(saveTopics([], [])).rejects.toThrow();
    expect(local.get(keys.topics)).toEqual(bad);
  }
});

function sample(): BookmarkBackup {
  const ref = { bookmarkId: a.id, url: a.url };
  return {
    version: 1,
    exportedAt: 1,
    notes: [{ ...ref, note: "original" }],
    contexts: [{ folderId: "1", context: "keywords", folderPath: "Other bookmarks" }],
    rules: [
      {
        scope: "host",
        key: "example.test",
        folderName: "Personal",
        hits: 1,
        misses: 0,
        lastUsed: 1,
        taught: true,
      },
    ],
    tags: [{ ...ref, tags: ["tag"] }],
    metadata: [{ ...ref, ...metadata, capturedAt: 1 }],
    topics,
  };
}

it("restores all collections under the writer locks and reexports the same data", async () => {
  const open = indexedDB.open.bind(indexedDB);
  const held: Set<string>[] = [];
  vi.spyOn(indexedDB, "open").mockImplementation((name, version) => {
    if (name === "foldsby-private-collections") held.push(new Set(locked));
    return open(name, version);
  });
  await importBackup(sample());
  expect(held).toEqual([
    new Set(["foldsby-bookmark-operation", ...Object.values(COLLECTION_LOCKS)]),
  ]);
  expect(await exportBackup(1)).toEqual(sample());
  expect(JSON.stringify([...local.values()])).not.toMatch(
    /example\.test|Personal|keywords|TypeScript/,
  );
});

it("keeps topics on legacy import and resets them only after reviewing an explicit empty catalog", async () => {
  await saveTopics([], topics);
  const original = structuredClone(local.get(keys.topics));
  const legacy = sample();
  delete legacy.topics;
  const review = await previewBackup(legacy);
  await importBackup(review.backup, review.resolved);
  expect(local.get(keys.topics)).toEqual(original);
  const reset = { ...sample(), topics: [] };
  await expect(importBackup(reset, review.resolved)).rejects.toThrow("Backup destinations changed");
  expect(await readTopics()).toEqual(topics);
  const approved = await previewBackup(reset);
  await importBackup(approved.backup, approved.resolved);
  expect(await readTopics()).toEqual([]);
});

it("validates the resulting native IDs before writing any encrypted collection", async () => {
  const before = sample();
  await importBackup(before);
  const incoming = sample();
  incoming.notes[0]!.note = "changed";
  const oversized = { ...a, id: "a".repeat(257) };
  vi.spyOn(chrome.bookmarks, "getTree").mockImplementationOnce(async () => [oversized]);
  incoming.contexts = [];
  await expect(importBackup(incoming)).rejects.toThrow();
  expect(await exportBackup(1)).toEqual(before);
});

it("never starts replacing collections if a local rollback snapshot cannot be read", async () => {
  await importBackup(sample());
  const before = structuredClone(local);
  vi.spyOn(localCollectionStore, "read").mockRejectedValueOnce(new Error("Temporary failure"));
  await expect(importBackup({ ...sample(), notes: [], rules: [] })).rejects.toThrow(
    "Temporary failure",
  );
  expect(local).toEqual(before);
  expect(await exportBackup(1)).toEqual(sample());
});

it("leaves all collections intact after a quota error writing local envelopes", async () => {
  await importBackup(sample());
  const before = structuredClone(local);
  vi.spyOn(chrome.storage.local, "set").mockRejectedValueOnce(new Error("Quota"));
  await expect(importBackup({ ...sample(), notes: [], rules: [] })).rejects.toThrow("Quota");
  expect(local).toEqual(before);
  expect(await exportBackup(1)).toEqual(sample());
});

it("restores the exact prior local envelopes when the IDB batch cannot start", async () => {
  await importBackup(sample());
  local.delete(keys.contexts);
  const before = structuredClone(local);
  const open = indexedDB.open.bind(indexedDB);
  let blocked = true;
  vi.spyOn(indexedDB, "open").mockImplementation((name, version) => {
    if (name === "foldsby-private-collections" && blocked) {
      blocked = false;
      throw new Error("IDB blocked");
    }
    return open(name, version);
  });
  await expect(
    importBackup({ ...sample(), notes: [], tags: [], metadata: [], rules: [] }),
  ).rejects.toThrow("IDB blocked");
  expect(local).toEqual(before);
  expect(await exportBackup(1)).toEqual({ ...sample(), contexts: [] });
});

it("round-trips a duplicate deletion and Undo without merging the private records", async () => {
  const copy = { ...b, url: a.url, index: 1 };
  const nodes = new Map([
    [a.id, { ...a, index: 0 }],
    [copy.id, copy],
  ]);
  const recovery = new Map<string, unknown>();
  Object.assign(chrome.storage, {
    session: {
      get: async (key: string) => ({ [key]: structuredClone(recovery.get(key)) }),
      set: async (values: Record<string, unknown>) => {
        for (const [key, value] of Object.entries(values))
          recovery.set(key, structuredClone(value));
      },
      remove: async (key: string) => {
        recovery.delete(key);
      },
    },
  });
  Object.assign(chrome.bookmarks, {
    getTree: async () => [
      {
        id: "0",
        title: "",
        children: [
          { id: "1", title: "Other bookmarks", parentId: "0", children: [...nodes.values()] },
        ],
      },
    ],
    get: async (id: string) => [nodes.get(id)],
    getChildren: async () => [...nodes.values()],
    remove: async (id: string) => {
      nodes.delete(id);
    },
    create: async (row: typeof copy) => {
      const created = { ...row, id: "13" };
      nodes.set(created.id, created);
      return created;
    },
  });
  await importBackup(sample());
  await setBookmarkKnowledge(copy.id, copy.url, "copied note", null);
  await setBookmarkTags(copy.id, copy.url, ["copied"]);
  await savePageMetadata(copy.id, copy.url, { ...metadata, description: "copy description" }, 2);
  const [kept, deleted] = (await loadLibrary()).bookmarks;
  await deleteReviewed([deleted!], [kept!], true);
  expect(await undoDeletedDuplicate()).toBe(true);
  await setBookmarkKnowledge("13", copy.url, "revised note", "copied note");
  const exported = await exportBackup(1);
  await importBackup(exported);
  expect(await exportBackup(1)).toEqual(exported);
  expect((await loadLibrary()).bookmarks).toMatchObject([
    { id: a.id, note: "original", tags: ["tag"], pageMeta: "blue" },
    { id: "13", note: "revised note", tags: ["copied"], pageMeta: "copy description" },
  ]);
  expect(exported.notes).toContainEqual({
    bookmarkId: copy.id,
    url: copy.url,
    note: "copied note",
    paused: true,
  });
  expect(exported.tags).toHaveLength(3);
  expect(exported.metadata).toHaveLength(3);
});
