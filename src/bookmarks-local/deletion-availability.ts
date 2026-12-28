import {
  BULK_UNDO_KEY,
  DUPLICATE_UNDO_KEY,
  readBulkUndo,
  readDeletedDuplicate,
} from "./duplicate-undo";

export interface DeletionAvailability {
  single: boolean;
  bulk: boolean;
}

interface DeletionSource {
  read(): Promise<DeletionAvailability>;
  subscribe(refresh: () => void): () => void;
}

// The library needs only the presence of valid recovery records. Keep
// private bookmark contents and Chrome's storage events at this boundary.
const sessionDeletions: DeletionSource = {
  async read() {
    const [single, bulk] = await Promise.all([readDeletedDuplicate(), readBulkUndo()]);
    return { single: !!single, bulk: !!bulk?.length };
  },
  subscribe(refresh) {
    const { onChanged } = chrome.storage.session;
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (DUPLICATE_UNDO_KEY in changes || BULK_UNDO_KEY in changes) refresh();
    };
    onChanged.addListener(changed);
    return () => onChanged.removeListener(changed);
  },
};

export function watchDeletionAvailability(
  update: (availability: DeletionAvailability) => void,
  failed: () => void,
  source: DeletionSource = sessionDeletions,
): () => void {
  // Subscribe before taking the first snapshot. A later edit or unmount
  // invalidates both a stale banner and an unrelated late error.
  let generation = 0;
  function refresh() {
    const current = ++generation;
    void source.read().then(
      (availability) => {
        if (current === generation) update(availability);
      },
      () => {
        if (current === generation) failed();
      },
    );
  }
  const unsubscribe = source.subscribe(refresh);
  refresh();
  return () => {
    generation++;
    unsubscribe();
  };
}
