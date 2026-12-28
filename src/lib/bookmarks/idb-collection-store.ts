import { bumpPrivateRevision, type CollectionStore } from "./collection-store";
import { localCollectionStore } from "./local-collection-store";

const DB_NAME = "foldsby-private-collections";
const STORE = "collections";
const VERSION = 1;

function openCollections(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
    request.onsuccess = () => resolve(request.result);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openCollections();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode, mode === "readwrite" ? { durability: "strict" } : {});
      tx.onabort = () => reject(tx.error ?? new Error("Collection storage aborted"));
      try {
        // An asynchronous request error aborts the entire transaction by default.
        // A synchronous error queuing a later put must also abort earlier puts.
        const request = work(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request.result);
      } catch (cause) {
        tx.abort();
        reject(cause);
      }
    });
  } finally {
    db.close();
  }
}

async function afterCommit(names: readonly string[]): Promise<void> {
  for (const name of names) {
    try {
      await localCollectionStore.remove(name);
    } catch {
      // The committed IndexedDB copy is authoritative, even if a legacy copy remains.
    }
  }
  try {
    await bumpPrivateRevision();
  } catch {
    // Other views refresh on the next explicit reload. The transaction already committed.
  }
}

/** All puts share a transaction. No legacy copy is removed until it commits. */
export async function writeIdbCollections(entries: ReadonlyMap<string, unknown>): Promise<void> {
  await run("readwrite", (store) => {
    let last: IDBRequest<IDBValidKey> | undefined;
    for (const [name, value] of entries) last = store.put(value, name);
    if (!last) throw new Error("Missing bookmark collections");
    return last;
  });
  await afterCommit([...entries.keys()]);
}

export const idbCollectionStore: CollectionStore = {
  read(name) {
    return run("readonly", (store) => store.get(name));
  },
  write(name, value) {
    return writeIdbCollections(new Map([[name, value]]));
  },
  async remove(name) {
    await run("readwrite", (store) => store.delete(name));
    await afterCommit([name]);
  },
};
