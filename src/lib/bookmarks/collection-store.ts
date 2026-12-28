/** Narrow persistence port for encrypted collection envelopes. */
export interface CollectionStore {
  read(name: string): Promise<unknown>;
  write(name: string, value: unknown): Promise<void>;
  remove(name: string): Promise<void>;
}

export const PRIVATE_REVISION_KEY = "bookmarks.privateRevision";

export async function bumpPrivateRevision(): Promise<void> {
  await chrome.storage.local.set({ [PRIVATE_REVISION_KEY]: Date.now() });
}
