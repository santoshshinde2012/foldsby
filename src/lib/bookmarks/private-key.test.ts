import { afterEach, expect, it, vi } from "vitest";
import { collectionKey } from "./private-key";

// Model IndexedDB's transaction ordering and structured-cloned keys. Keep
// cryptography real, including verifying a second context can use the key.
function keyStore(initial?: CryptoKey, abortWrite = false) {
  let stored = initial;
  const close = vi.fn();
  const add = vi.fn();
  const transaction = vi.fn(
    (_store: string, mode: IDBTransactionMode, _options?: IDBTransactionOptions) => {
      let candidate: CryptoKey | undefined;
      const read = { result: undefined as CryptoKey | undefined, onsuccess: () => {} };
      const tx = {
        oncomplete: () => {},
        onabort: () => {},
        objectStore: () => ({
          get: () => read,
          add: (key: CryptoKey) => {
            add();
            candidate = key;
          },
        }),
      };
      queueMicrotask(() => {
        read.result = structuredClone(stored);
        read.onsuccess();
        if (candidate) {
          if (mode !== "readwrite" || stored || abortWrite) return tx.onabort();
          stored = structuredClone(candidate);
        }
        tx.oncomplete();
      });
      return tx;
    },
  );
  vi.stubGlobal("indexedDB", {
    open() {
      const request = { result: { close, transaction }, onsuccess: () => {} };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  });
  return { transaction, close, add };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("commits a single non-extractable key before racing contexts can write either collection", async () => {
  const { transaction, close, add } = keyStore();
  const [one, two] = await Promise.all([collectionKey(true), collectionKey(true)]);
  const later = await collectionKey(false);
  expect(add).toHaveBeenCalledOnce();
  expect(transaction).toHaveBeenCalledWith("keys", "readwrite", { durability: "strict" });
  expect(close).toHaveBeenCalledTimes(3);
  expect(later.extractable).toBe(false);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const algorithm = { name: "AES-GCM", iv };
  const text = new TextEncoder().encode("shared");
  const ciphertext = await crypto.subtle.encrypt(algorithm, one, text);
  for (const key of [two, later]) {
    expect(new Uint8Array(await crypto.subtle.decrypt(algorithm, key, ciphertext))).toEqual(text);
  }
});

it("a missing or invalid key is never silently replaced", async () => {
  const missing = keyStore();
  await expect(collectionKey(false)).rejects.toThrow();
  expect(missing.add).not.toHaveBeenCalled();
  expect(missing.close).toHaveBeenCalledOnce();
  const exportable = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const invalid = keyStore(exportable);
  await expect(collectionKey(true)).rejects.toThrow();
  expect(invalid.add).not.toHaveBeenCalled();
  expect(invalid.close).toHaveBeenCalledOnce();
});

it("never hands a key to an encrypting caller if IndexedDB aborts its commit", async () => {
  const { close } = keyStore(undefined, true);
  await expect(collectionKey(true)).rejects.toThrow("Key storage aborted");
  await expect(collectionKey(false)).rejects.toThrow("missing");
  expect(close).toHaveBeenCalledTimes(2);
});
