import { afterEach, expect, it, vi } from "vitest";
import { BOOKMARK_DATA_KEYS } from "./data-keys";
import { readCollection, writeCollection } from "./private-collections";

vi.unmock("./private-collections");
const loadKey = vi.hoisted(() => vi.fn<(create: boolean) => Promise<CryptoKey>>());
vi.mock("./private-key", () => ({ collectionKey: loadKey }));

afterEach(() => {
  vi.unstubAllGlobals();
});

it("encrypts legacy plaintext notes while migrating from local storage into IndexedDB", async () => {
  loadKey.mockResolvedValue(
    await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]),
  );
  const local = new Map<string, unknown>();
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: async (key: string) => ({ [key]: local.get(key) }),
        set: async (entries: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(entries)) local.set(key, value);
        },
        remove: async (key: string) => {
          local.delete(key);
        },
      },
    },
  });
  const rows = [{ bookmarkId: "1", url: "https://example.test", note: "secret" }];
  local.set(BOOKMARK_DATA_KEYS.knowledge, rows);
  const parse = (value: unknown) => value as typeof rows;
  expect(await readCollection(BOOKMARK_DATA_KEYS.knowledge, parse)).toEqual(rows);
  expect(local.has(BOOKMARK_DATA_KEYS.knowledge)).toBe(false);
  await writeCollection(BOOKMARK_DATA_KEYS.knowledge, rows);
  expect(JSON.stringify([...local.values()])).not.toContain("secret");
  expect(await readCollection(BOOKMARK_DATA_KEYS.knowledge, parse)).toEqual(rows);
});
