/** Native bookmark operations share singleton recovery journals. Refuse a
 * second operation while the first awaits Chrome, including across tabs.
 * Never queue an old approval to execute after the person leaves its surface. */
export class BookmarkOperationInProgressError extends Error {
  constructor() {
    super("Another bookmark operation is still finishing. Try again when it completes.");
    this.name = "BookmarkOperationInProgressError";
  }
}

let active = false;

export async function withBookmarkOperation<T>(operation: () => Promise<T>): Promise<T> {
  if (active) throw new BookmarkOperationInProgressError();
  active = true;
  try {
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (!locks) return await operation();
    return await locks.request("foldsby-bookmark-operation", { ifAvailable: true }, (lock) => {
      if (!lock) throw new BookmarkOperationInProgressError();
      return operation();
    });
  } finally {
    active = false;
  }
}
