import type { Page } from "@playwright/test";

// Verify the installed bundle's storage independently in the extension origin.
// Use the non-extractable key in place. Only test fixture rules leave the page.
export function readStoredRules(page: Page): Promise<unknown[]> {
  return page.evaluate(async () => {
    const name = "bookmarks.rules";
    const stored = (await chrome.storage.local.get(name))[name];
    if (stored === undefined) return [];
    if (
      !stored ||
      typeof stored !== "object" ||
      !("version" in stored) ||
      stored.version !== 1 ||
      !("iv" in stored) ||
      typeof stored.iv !== "string" ||
      !("ciphertext" in stored) ||
      typeof stored.ciphertext !== "string"
    ) {
      throw new Error("Expected encrypted filing rules");
    }
    const key = await new Promise<CryptoKey>((resolve, reject) => {
      const open = indexedDB.open("foldsby-private-storage", 1);
      open.onupgradeneeded = () => open.transaction?.abort();
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const read = db.transaction("keys").objectStore("keys").get("data-v1");
        read.onerror = () => reject(read.error);
        read.onsuccess = () => resolve(read.result);
        db.close();
      };
    });
    if (
      !(key instanceof CryptoKey) ||
      key.extractable ||
      key.algorithm.name !== "AES-GCM" ||
      (key.algorithm as AesKeyAlgorithm).length !== 256
    ) {
      throw new Error("Invalid filing key");
    }
    const bytes = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
    const clear = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes(stored.iv), additionalData: new TextEncoder().encode(name) },
      key,
      bytes(stored.ciphertext),
    );
    const rules: unknown = JSON.parse(new TextDecoder().decode(clear));
    if (!Array.isArray(rules)) throw new Error("Invalid stored filing rules");
    return rules;
  });
}
