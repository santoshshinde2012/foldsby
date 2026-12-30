import { BOOKMARK_DATA_KEYS, COLLECTION_LOCKS } from "./data-keys";
import { readCollection, writeCollection } from "./private-collections";
import { TopicCatalogSchema, type Topic } from "./topic-catalog";

export class TopicConflictError extends Error {
  constructor() {
    super("Topics changed since editing began");
    this.name = "TopicConflictError";
  }
}

function readStored(): Promise<Topic[]> {
  return readCollection(BOOKMARK_DATA_KEYS.topics, (value) => TopicCatalogSchema.parse(value));
}

export function readTopics(): Promise<Topic[]> {
  return navigator.locks.request(COLLECTION_LOCKS.topics, readStored);
}

/** Keep catalog edits out while a reviewed change uses the current values. */
export function withTopicsLocked<T>(use: (topics: readonly Topic[]) => Promise<T>): Promise<T> {
  return navigator.locks.request(COLLECTION_LOCKS.topics, async () => use(await readStored()));
}

/** Relationships and aliases can conflict across rows. Save the validated
 * catalog as one unit and require a fresh review after any concurrent edit. */
export async function saveTopics(
  expected: readonly Topic[],
  next: readonly Topic[],
): Promise<void> {
  const before = TopicCatalogSchema.parse(expected);
  const after = TopicCatalogSchema.parse(next);
  await navigator.locks.request(COLLECTION_LOCKS.topics, async () => {
    const current = await readStored();
    if (JSON.stringify(current) !== JSON.stringify(before)) throw new TopicConflictError();
    await writeCollection(BOOKMARK_DATA_KEYS.topics, after);
  });
}
