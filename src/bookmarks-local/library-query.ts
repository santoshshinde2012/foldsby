import { loadLibrary, type LibraryData } from "./library-data";

const CACHE_MS = 1500;

let cached: { at: number; data: LibraryData } | null = null;
let pending: Promise<LibraryData> | null = null;

/** Coalesce address-bar lookups until the next native or private data edit. */
export async function queryLibrary(invalidate = false): Promise<LibraryData> {
  if (invalidate) invalidateLibraryQuery();
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.data;
  if (pending) return pending;
  const request = loadLibrary(cached?.data ?? null).then((data) => {
    // An old result must never become a navigation target after a change.
    if (pending !== request) throw new DOMException("Library changed", "AbortError");
    cached = { at: Date.now(), data };
    return data;
  });
  pending = request;
  try {
    return await request;
  } finally {
    if (pending === request) pending = null;
  }
}

export function invalidateLibraryQuery(): void {
  cached = null;
  pending = null;
}
