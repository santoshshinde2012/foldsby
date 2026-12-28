/** In-memory IndexedDB used by unit tests. Production Chrome already provides IndexedDB. */
type Store = Map<string, unknown>;

interface MemoryDatabase {
  name: string;
  version: number;
  stores: Map<string, Store>;
}

function clone<T>(value: T): T {
  return value === undefined ? value : structuredClone(value);
}

function request<T>(tx: MemoryTransaction, run: () => T): IDBRequest<T> {
  const req = {
    result: undefined as T | undefined,
    error: null as DOMException | null,
    onsuccess: null as ((event: Event) => void) | null,
    onerror: null as ((event: Event) => void) | null,
  };
  tx.pending += 1;
  queueMicrotask(() => {
    try {
      req.result = run();
      req.onsuccess?.(new Event("success"));
    } catch (cause) {
      req.error = cause instanceof DOMException ? cause : new DOMException(String(cause));
      req.onerror?.(new Event("error"));
      tx.abort();
    } finally {
      tx.pending -= 1;
      tx.finish();
    }
  });
  return req as unknown as IDBRequest<T>;
}

interface MemoryTransaction {
  pending: number;
  aborted: boolean;
  finish(): void;
  abort(): void;
}

function objectStore(store: Store, tx: MemoryTransaction) {
  return {
    get(key: IDBValidKey) {
      return request(tx, () => clone(store.get(String(key))));
    },
    put(value: unknown, key: IDBValidKey) {
      return request(tx, () => {
        store.set(String(key), clone(value));
        return key;
      });
    },
    add(value: unknown, key: IDBValidKey) {
      return request(tx, () => {
        if (store.has(String(key))) throw new DOMException("Key exists", "ConstraintError");
        store.set(String(key), clone(value));
        return key;
      });
    },
    delete(key: IDBValidKey) {
      return request(tx, () => {
        store.delete(String(key));
        return undefined;
      });
    },
  };
}

function database(memory: MemoryDatabase): IDBDatabase {
  return {
    name: memory.name,
    version: memory.version,
    objectStoreNames: {
      contains: (name: string) => memory.stores.has(name),
    },
    createObjectStore(name: string) {
      if (!memory.stores.has(name)) memory.stores.set(name, new Map());
      const tx: MemoryTransaction = {
        pending: 0,
        aborted: false,
        finish() {},
        abort() {},
      };
      return objectStore(memory.stores.get(name)!, tx);
    },
    close() {
      /* memory databases stay available for the next open */
    },
    transaction(storeNames: string | string[]) {
      const names = Array.isArray(storeNames) ? storeNames : [storeNames];
      const tx: MemoryTransaction & {
        error: DOMException | null;
        oncomplete: ((event: Event) => void) | null;
        onabort: ((event: Event) => void) | null;
        started: boolean;
      } = {
        pending: 0,
        aborted: false,
        started: false,
        error: null,
        oncomplete: null,
        onabort: null,
        finish() {
          if (!tx.started || tx.pending > 0 || tx.aborted) return;
          queueMicrotask(() => {
            if (tx.pending === 0 && !tx.aborted) tx.oncomplete?.(new Event("complete"));
          });
        },
        abort() {
          if (tx.aborted) return;
          tx.aborted = true;
          tx.error = tx.error ?? new DOMException("Transaction aborted", "AbortError");
          queueMicrotask(() => tx.onabort?.(new Event("abort")));
        },
      };
      queueMicrotask(() => {
        tx.started = true;
        tx.finish();
      });
      return {
        get error() {
          return tx.error;
        },
        set oncomplete(handler: ((event: Event) => void) | null) {
          tx.oncomplete = handler;
        },
        get oncomplete() {
          return tx.oncomplete;
        },
        set onabort(handler: ((event: Event) => void) | null) {
          tx.onabort = handler;
        },
        get onabort() {
          return tx.onabort;
        },
        objectStore(name: string) {
          const store = memory.stores.get(name);
          if (!store || (names.length > 0 && !names.includes(name)))
            throw new DOMException("Missing store");
          return objectStore(store, tx);
        },
        abort() {
          tx.abort();
        },
      } as unknown as IDBTransaction;
    },
  } as unknown as IDBDatabase;
}

export function createMemoryIndexedDB(): IDBFactory {
  const databases = new Map<string, MemoryDatabase>();
  return {
    open(name: string, version = 1) {
      const req = {
        result: undefined as IDBDatabase | undefined,
        error: null as DOMException | null,
        transaction: null as IDBTransaction | null,
        onupgradeneeded: null as ((event: IDBVersionChangeEvent) => void) | null,
        onsuccess: null as ((event: Event) => void) | null,
        onerror: null as ((event: Event) => void) | null,
      };
      queueMicrotask(() => {
        let memory = databases.get(name);
        const upgrading = !memory || version > memory.version;
        if (!memory) {
          memory = { name, version, stores: new Map() };
          databases.set(name, memory);
        } else if (version > memory.version) {
          memory.version = version;
        }
        const db = database(memory);
        req.result = db;
        if (upgrading) {
          req.transaction = db.transaction([], "versionchange");
          req.onupgradeneeded?.(new Event("upgradeneeded") as IDBVersionChangeEvent);
        }
        req.onsuccess?.(new Event("success"));
      });
      return req as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;
}

export function resetMemoryIndexedDB(): void {
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    writable: true,
    value: createMemoryIndexedDB(),
  });
}
