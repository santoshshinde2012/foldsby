import { z } from "zod";
import { BOOKMARK_DATA_KEYS, COLLECTION_LOCKS, IDB_COLLECTION_KEYS } from "./data-keys";
import { collectionKey } from "./private-key";
import type { CollectionStore } from "./collection-store";
import { idbCollectionStore, writeIdbCollections } from "./idb-collection-store";
import { localCollectionStore } from "./local-collection-store";

type Collection = (typeof BOOKMARK_DATA_KEYS)[keyof typeof BOOKMARK_DATA_KEYS];
const envelope = z
  .object({
    version: z.literal(1),
    iv: z.string().length(16),
    ciphertext: z.string().min(24),
  })
  .strict();
const utf8 = new TextEncoder();

function storeFor(name: Collection): CollectionStore {
  return IDB_COLLECTION_KEYS.has(name) ? idbCollectionStore : localCollectionStore;
}

// Chrome extension storage accepts JSON values. Chunk the conversion to
// avoid passing an entire notebook as arguments to String.fromCharCode.
function encode(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(text);
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

async function seal(name: Collection, rows: readonly unknown[]) {
  const key = await collectionKey(true);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8.encode(name) },
    key,
    utf8.encode(JSON.stringify(rows)),
  );
  return { version: 1 as const, iv: encode(iv), ciphertext: encode(new Uint8Array(bytes)) };
}

async function open(name: Collection, raw: unknown): Promise<unknown> {
  const sealed = envelope.parse(raw);
  const iv = decode(sealed.iv);
  if (iv.length !== 12) throw new Error("Invalid bookmark collection IV");
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: utf8.encode(name) },
    await collectionKey(false),
    decode(sealed.ciphertext),
  );
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
}

export async function writeCollection(name: Collection, rows: readonly unknown[]): Promise<void> {
  await storeFor(name).write(name, await seal(name, rows));
}

// The caller holds its normal collection lock for reads as well as writes.
// A pre-encryption array is validated first and only replaced in one set.
// Unknown formats, failed decryption and failed migration must all abort
// the caller's mutation, even when its intended result is an empty list.
export async function readCollection<T>(
  name: Collection,
  parse: (value: unknown) => T[],
  { migrate = true } = {},
): Promise<T[]> {
  const store = storeFor(name);
  const primary = await store.read(name);
  // Only a successful read of a missing IDB key permits consulting the legacy
  // store. Neither read may turn an error into an empty collection.
  const legacy = primary === undefined && store === idbCollectionStore;
  const raw = legacy ? await localCollectionStore.read(name) : primary;
  if (raw === undefined) return [];
  if (Array.isArray(raw)) {
    const validated = parse(raw);
    if (migrate) await writeCollection(name, raw);
    return validated;
  }
  const validated = parse(await open(name, raw));
  if (migrate && legacy) await store.write(name, raw);
  return validated;
}

type CollectionSnapshot = Record<
  Exclude<keyof typeof BOOKMARK_DATA_KEYS, "topics">,
  readonly unknown[]
> & {
  topics: readonly unknown[] | undefined;
};

function withCollectionLocks(operation: () => Promise<void>): Promise<void> {
  const locks = globalThis.navigator?.locks;
  if (!locks) return operation();
  // Keep every single-collection writer out through commit and any rollback.
  const names = Object.values(COLLECTION_LOCKS);
  function acquire(index: number): Promise<void> {
    const name = names[index];
    return name ? locks.request(name, () => acquire(index + 1)) : operation();
  }
  return acquire(0);
}

/** Replace a fully validated backup. Chrome local storage and IndexedDB have
 * separate transactions. Stage all ciphertext before the first write and keep
 * the exact old local values, including any unreadable envelopes, for rollback.
 * This also permits an explicit restore when the previous key has been lost. */
export async function replaceCollections(snapshot: CollectionSnapshot): Promise<void> {
  await withCollectionLocks(async () => {
    const idb = new Map<Collection, unknown>();
    const local: Record<string, unknown> = {};
    const previous: Record<string, unknown> = {};
    const absent: Collection[] = [];
    for (const field of Object.keys(BOOKMARK_DATA_KEYS) as (keyof CollectionSnapshot)[]) {
      const name = BOOKMARK_DATA_KEYS[field];
      const rows = snapshot[field];
      // Legacy backups predate topics. Leave the existing encrypted value
      // untouched, even when it cannot currently be read.
      if (rows === undefined) continue;
      const sealed = await seal(name, rows);
      if (IDB_COLLECTION_KEYS.has(name)) {
        idb.set(name, sealed);
      } else {
        local[name] = sealed;
        const value = await localCollectionStore.read(name);
        if (value === undefined) absent.push(name);
        else previous[name] = value;
      }
    }

    await chrome.storage.local.set(local);
    try {
      await writeIdbCollections(idb);
    } catch (cause) {
      try {
        for (const name of absent) await localCollectionStore.remove(name);
        if (Object.keys(previous).length) await chrome.storage.local.set(previous);
      } catch (rollback) {
        throw new AggregateError([cause, rollback], "Could not restore previous bookmark data");
      }
      throw cause;
    }
  });
}
