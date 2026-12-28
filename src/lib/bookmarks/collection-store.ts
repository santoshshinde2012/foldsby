/** Narrow persistence port for encrypted collection envelopes. */
export interface CollectionStore {
  read(name: string): Promise<unknown>;
  write(name: string, value: unknown): Promise<void>;
  remove(name: string): Promise<void>;
}

export const PRIVATE_REVISION_KEY = "bookmarks.privateRevision";

let revisionCounter = 0;

/** Strictly unique so same-millisecond writes always notify other views. */
export async function bumpPrivateRevision(): Promise<void> {
  revisionCounter += 1;
  const stamp = `${Date.now()}-${revisionCounter}-${crypto.randomUUID()}`;
  await chrome.storage.local.set({ [PRIVATE_REVISION_KEY]: stamp });
}
