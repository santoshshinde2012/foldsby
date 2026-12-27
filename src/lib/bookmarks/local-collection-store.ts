import type { CollectionStore } from "./collection-store";

/** chrome.storage.local adapter for lightweight encrypted collections. */
export const localCollectionStore: CollectionStore = {
  async read(name) {
    return (await chrome.storage.local.get(name))[name];
  },
  async write(name, value) {
    await chrome.storage.local.set({ [name]: value });
  },
  async remove(name) {
    await chrome.storage.local.remove(name);
  },
};
