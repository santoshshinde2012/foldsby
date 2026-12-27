// A structured-cloned CryptoKey stays non-extractable in the extension's
// IndexedDB. Do not export key bytes into chrome.storage alongside the data.
const STORE = "keys";
const KEY_ID = "data-v1";

function openKeyStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("foldsby-private-storage", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// Key generation is asynchronous and would let an open transaction expire.
// Recheck inside a read/write transaction so racing tabs and the service
// worker all use the first key committed, and wait for commit before use.
function lookup(db: IDBDatabase, candidate?: CryptoKey): Promise<unknown> {
  return new Promise((resolve, reject) => {
    // Ask Chrome to flush the key before writing ciphertext to a different store.
    const transaction = candidate
      ? db.transaction(STORE, "readwrite", { durability: "strict" })
      : db.transaction(STORE, "readonly");
    const store = transaction.objectStore(STORE);
    const read = store.get(KEY_ID);
    let selected: unknown;
    transaction.onabort = () => reject(transaction.error ?? new Error("Key storage aborted"));
    transaction.oncomplete = () => resolve(selected);
    read.onsuccess = () => {
      selected = read.result;
      if (selected === undefined && candidate) {
        selected = candidate;
        try {
          store.add(candidate, KEY_ID);
        } catch {
          transaction.abort();
        }
      }
    };
  });
}

export async function collectionKey(create: boolean): Promise<CryptoKey> {
  const db = await openKeyStore();
  try {
    let key = await lookup(db);
    if (key === undefined && create) {
      const candidate = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
        "encrypt",
        "decrypt",
      ]);
      key = await lookup(db, candidate);
    }
    if (
      !(key instanceof CryptoKey) ||
      key.type !== "secret" ||
      key.extractable ||
      key.algorithm.name !== "AES-GCM" ||
      (key.algorithm as AesKeyAlgorithm).length !== 256 ||
      !key.usages.includes("encrypt") ||
      !key.usages.includes("decrypt")
    )
      throw new Error("Bookmark encryption key missing or invalid");
    return key;
  } finally {
    db.close();
  }
}
