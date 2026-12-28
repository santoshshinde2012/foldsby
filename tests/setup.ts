import { beforeEach, vi } from "vitest";
import catalog from "../locales/en/messages.json";
import { TEST_MESSAGE_SOURCE } from "../src/i18n/runtime";
import { resetMemoryIndexedDB } from "./memory-idb";

resetMemoryIndexedDB();
beforeEach(() => {
  resetMemoryIndexedDB();
});

type Entry = { message: string; placeholders?: Record<string, { content: string }> };
const messages: Record<string, Entry> = catalog;
Object.defineProperty(globalThis, TEST_MESSAGE_SOURCE, {
  configurable: true,
  value: {
    getMessage(key: string, values: string[] = []) {
      const entry = messages[key];
      return (
        entry?.message.replace(/\$(\w+)\$/g, (_, name: string) => {
          const slot = entry.placeholders?.[name]?.content.slice(1);
          return values[Number(slot) - 1] ?? "";
        }) ?? ""
      );
    },
  },
});

// The worker and filing tests use plain in-memory Chrome ports, including
// synchronous event ordering and raw rule assertions. The collection suite
// opts back into the production adapter and real Web Crypto.
vi.mock("../src/lib/bookmarks/private-collections", () => ({
  async readCollection<T>(name: string, parse: (value: unknown) => T[]) {
    const raw: unknown = (await chrome.storage.local.get(name))[name];
    return raw === undefined ? [] : parse(raw);
  },
  async writeCollection(name: string, value: readonly unknown[]) {
    await chrome.storage.local.set({ [name]: value });
  },
}));
