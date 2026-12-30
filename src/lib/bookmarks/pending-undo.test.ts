import { afterEach, expect, it, vi } from "vitest";
import { onTidyUndoChanged } from "./pending-undo";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("refreshes move recovery only for journal changes, never for folder cleanup receipts", () => {
  type Listener = (changes: Record<string, chrome.storage.StorageChange>) => void;
  const onChanged = { addListener: vi.fn<(fn: Listener) => void>(), removeListener: vi.fn() };
  vi.stubGlobal("chrome", { storage: { session: { onChanged } } });
  const refresh = vi.fn();
  const unsubscribe = onTidyUndoChanged(refresh);
  const [notify] = onChanged.addListener.mock.calls[0]!;

  notify({ "bookmarks.cleanupReceipt": { newValue: {} } });
  notify({ "bookmarks.cleanupReceipt": { oldValue: {} } });
  notify({ "bm-suppress-moved:1": { newValue: true } });
  expect(refresh).not.toHaveBeenCalled();

  notify({ "bm-tidy-undo": { newValue: {} } });
  notify({ "bm-tidy-undo": { oldValue: {} }, "bookmarks.cleanupReceipt": { newValue: {} } });
  expect(refresh).toHaveBeenCalledTimes(2);

  unsubscribe();
  expect(onChanged.removeListener).toHaveBeenCalledWith(notify);
});
