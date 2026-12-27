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

function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openCollections().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let settled = false;
        const finish = (error?: unknown, value?: T) => {
          if (settled) return;
          settled = true;
          db.close();
          if (error) reject(error);
          else resolve(value as T);
        };
        try {
          const tx = db.transaction(
            STORE,
            mode,
            mode === "readwrite" ? { durability: "strict" } : {},
          );
          const request = work(tx.objectStore(STORE));
          tx.onabort = () => finish(tx.error ?? new Error("Collection storage aborted"));
          tx.oncomplete = () => finish(undefined, request.result);
          request.onerror = () => tx.abort();
        } catch (cause) {
          finish(cause);
        }
      }),
  );
}

async function readLocal(name: string): Promise<unknown> {
  try {
    return await localCollectionStore.read(name);
  } catch {
    return undefined;
  }
}

/** IndexedDB adapter for larger encrypted collections, with local fallback in tests. */
export const idbCollectionStore: CollectionStore = {
  async read(name) {
    if (typeof indexedDB === "undefined") return localCollectionStore.read(name);
    try {
      const stored = await run("readonly", (store) => store.get(name));
      if (stored !== undefined) return stored;
    } catch {
      // A missing or blocked database still allows a local migration read.
    }
    return readLocal(name);
  },
  async write(name, value) {
    if (typeof indexedDB === "undefined") {
      await localCollectionStore.write(name, value);
      return;
    }
    await run("readwrite", (store) => store.put(value, name));
    try {
      await localCollectionStore.remove(name);
    } catch {
      // The encrypted IndexedDB copy is authoritative after a successful write.
    }
    try {
      await bumpPrivateRevision();
    } catch {
      // Other views refresh on the next explicit reload if the revision write fails.
    }
  },
  async remove(name) {
    if (typeof indexedDB === "undefined") {
      await localCollectionStore.remove(name);
      return;
    }
    await run("readwrite", (store) => store.delete(name));
    try {
      await localCollectionStore.remove(name);
    } catch {
      /* already gone */
    }
    try {
      await bumpPrivateRevision();
    } catch {
      /* ignore */
    }
  },
};

export function usesIndexedDbCollections(): boolean {
  return typeof indexedDB !== "undefined";
}
