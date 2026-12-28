import { afterEach, expect, it, vi } from "vitest";
import { invalidateLibraryQuery, queryLibrary } from "./library-query";
import { loadLibrary, type LibraryData } from "./library-data";

vi.mock("./library-data", () => ({ loadLibrary: vi.fn() }));

afterEach(() => {
  invalidateLibraryQuery();
  vi.resetAllMocks();
});

const library = (): LibraryData => ({
  bookmarks: [],
  folders: [],
  paused: [],
  contexts: new Map(),
});

it("a delayed address bar lookup cannot repopulate the cache after a native edit", async () => {
  let complete!: (data: LibraryData) => void;
  const live = library();
  vi.mocked(loadLibrary)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    )
    .mockResolvedValueOnce(live);
  const stale = queryLibrary();
  invalidateLibraryQuery();
  const current = queryLibrary();
  complete(library());
  await expect(stale).rejects.toMatchObject({ name: "AbortError" });
  expect(await current).toBe(live);
  expect(await queryLibrary()).toBe(live);
  expect(loadLibrary).toHaveBeenCalledTimes(2);
});

it("a failed address bar lookup cannot clear a newer pending read", async () => {
  let fail!: (error: Error) => void;
  let complete!: (data: LibraryData) => void;
  const live = library();
  vi.mocked(loadLibrary)
    .mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      }),
    )
    .mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
  const first = queryLibrary();
  const current = queryLibrary(true);
  fail(new Error("unavailable"));
  await expect(first).rejects.toThrow("unavailable");
  const shared = queryLibrary();
  complete(live);
  await expect(current).resolves.toBe(live);
  await expect(shared).resolves.toBe(live);
  expect(loadLibrary).toHaveBeenCalledTimes(2);
});
