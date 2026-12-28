import { afterEach, expect, it, vi } from "vitest";
import { BULK_UNDO_KEY, DUPLICATE_UNDO_KEY } from "./duplicate-undo";
import { watchDeletionAvailability, type DeletionAvailability } from "./deletion-availability";

afterEach(() => vi.unstubAllGlobals());

it("subscribes before loading both banners, ignores unrelated changes and validates stored records", async () => {
  const record = { title: "Guide", url: "https://docs.test/", parentId: "folder", index: 0 };
  const store: Record<string, unknown> = { [DUPLICATE_UNDO_KEY]: record, [BULK_UNDO_KEY]: [] };
  const addListener = vi.fn<(listener: (changes: Record<string, unknown>) => void) => void>();
  const removeListener = vi.fn();
  const get = vi.fn(async (key: string) => ({ [key]: store[key] }));
  vi.stubGlobal("chrome", {
    storage: { session: { get, onChanged: { addListener, removeListener } } },
  });
  const update = vi.fn(),
    failed = vi.fn();
  const stop = watchDeletionAvailability(update, failed);
  const changed = addListener.mock.calls[0]![0];
  expect(addListener.mock.invocationCallOrder[0]).toBeLessThan(get.mock.invocationCallOrder[0]!);
  await vi.waitFor(() => expect(update).toHaveBeenCalledWith({ single: true, bulk: false }));
  changed({ unrelated: {} });
  expect(get).toHaveBeenCalledTimes(2);
  delete store[DUPLICATE_UNDO_KEY];
  store[BULK_UNDO_KEY] = [record];
  changed({ [BULK_UNDO_KEY]: {} });
  await vi.waitFor(() => expect(update).toHaveBeenLastCalledWith({ single: false, bulk: true }));
  store[DUPLICATE_UNDO_KEY] = {};
  changed({ [DUPLICATE_UNDO_KEY]: {} });
  await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(1));
  expect(update).toHaveBeenCalledTimes(2);
  stop();
  expect(removeListener).toHaveBeenCalledWith(changed);
});

it("drops superseded successes, late failures and reads that finish after unsubscribe", async () => {
  let refresh: () => void;
  const pending: { resolve: (value: DeletionAvailability) => void; reject: () => void }[] = [];
  const update = vi.fn(),
    failed = vi.fn(),
    unsubscribe = vi.fn();
  const stop = watchDeletionAvailability(update, failed, {
    subscribe(callback) {
      refresh = callback;
      return unsubscribe;
    },
    read: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  });
  refresh!();
  refresh!();
  const current = { single: false, bulk: true };
  pending[2]!.resolve(current);
  pending[1]!.reject();
  pending[0]!.resolve({ single: true, bulk: false });
  await Promise.resolve();
  expect(update.mock.calls).toEqual([[current]]);
  expect(failed).not.toHaveBeenCalled();
  refresh!();
  stop();
  pending[3]!.resolve({ single: false, bulk: false });
  await Promise.resolve();
  expect(unsubscribe).toHaveBeenCalledOnce();
  expect(update).toHaveBeenCalledOnce();
});
