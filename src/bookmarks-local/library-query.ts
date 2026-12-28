import { loadLibrary, type LibraryData } from "./library-data";

const CACHE_MS = 1500;

let cached: { at: number; data: LibraryData } | null = null;
let pending: Promise<LibraryData> | null = null;

/** Shared cached library snapshot for Library, Side Panel and Omnibox. */
export async function queryLibrary(invalidate = false): Promise<LibraryData> {
  const now = Date.now();
  if (!invalidate && cached && now - cached.at < CACHE_MS) return cached.data;
  if (!invalidate && pending) return pending;
  pending = loadLibrary(invalidate ? null : (cached?.data ?? null)).then((data) => {
    cached = { at: Date.now(), data };
    pending = null;
    return data;
  });
  try {
    return await pending;
  } catch (cause) {
    pending = null;
    throw cause;
  }
}

export function invalidateLibraryQuery(): void {
  cached = null;
}
