import { afterEach, expect, it, vi } from "vitest";
import { SELECTION_READY, TAKE_SELECTION } from "./selection-channel";
import { listenForSelection } from "./useSelectionSearch";

function setup(tab = false) {
  vi.useFakeTimers();
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const getCurrent = vi.fn(async () => ({ id: 4 }));
  const sendMessage = vi.fn<() => Promise<unknown>>(async () => null);
  const addListener = vi.fn<(fn: (message: unknown) => void) => void>();
  const removeListener = vi.fn();
  vi.stubGlobal("chrome", {
    tabs: { getCurrent: async () => (tab ? { id: 44 } : undefined) },
    windows: { getCurrent },
    runtime: { sendMessage, onMessage: { addListener, removeListener } },
  });
  const onSearch = vi.fn();
  const onPanel = vi.fn();
  const start = () => listenForSelection(onSearch, onPanel);
  const notify = () => addListener.mock.calls.at(-1)![0](SELECTION_READY);
  return {
    start,
    onPanel,
    notify,
    removeListener,
    addListener,
    sendMessage,
    getCurrent,
    errors,
    onSearch,
  };
}
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const settle = () => vi.advanceTimersByTimeAsync(0);

it("skips all worker messages and listeners in the ordinary library tab", async () => {
  const s = setup(true);
  const stop = s.start();
  await settle();
  expect(s.onPanel).not.toHaveBeenCalled();
  expect(s.sendMessage).not.toHaveBeenCalled();
  expect(s.addListener).not.toHaveBeenCalled();
  stop();
});

it("cancels the first StrictMode check and binds the panel to its original window", async () => {
  const s = setup();
  s.sendMessage.mockResolvedValueOnce("System Design");
  s.start()();
  const stop = s.start();
  await settle();
  expect(s.onSearch.mock.calls).toEqual([["System Design"]]);
  expect(s.onPanel).toHaveBeenCalledTimes(1);
  s.getCurrent.mockResolvedValue({ id: 9 });
  s.notify();
  await settle();
  expect(s.sendMessage.mock.calls).toEqual([
    [{ type: TAKE_SELECTION, windowId: 4 }],
    [{ type: TAKE_SELECTION, windowId: 4 }],
  ]);
  stop();
  expect(s.removeListener).toHaveBeenCalledWith(s.addListener.mock.calls.at(-1)![0]);
  s.notify();
  await settle();
  expect(s.sendMessage).toHaveBeenCalledTimes(2);
});

it("coalesces concurrent notifications so an older response cannot overwrite the latest query", async () => {
  const s = setup();
  let finish!: (value: string) => void;
  s.sendMessage
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce("Decorator");
  const stop = s.start();
  await settle();
  s.notify();
  s.notify();
  await settle();
  finish("System Design");
  await settle();
  expect(s.onSearch.mock.calls.at(-1)).toEqual(["Decorator"]);
  expect(s.sendMessage).toHaveBeenCalledTimes(2);
  stop();
});

it("ignores an in-flight response after panel cleanup and recovers from a failed read", async () => {
  const s = setup();
  let finish!: (value: string) => void;
  s.sendMessage.mockRejectedValueOnce(new Error("private")).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const stop = s.start();
  await settle();
  expect(s.errors.mock.calls).toEqual([["[SELECTION_SEARCH_FAILED]"]]);
  s.notify();
  await settle();
  stop();
  finish("late");
  await settle();
  expect(s.onSearch).not.toHaveBeenCalled();
});

it("does not register a receiver after failed or abandoned owner checks", async () => {
  const s = setup();
  s.getCurrent.mockRejectedValueOnce(new Error("private"));
  s.start()();
  await settle();
  expect(s.errors).not.toHaveBeenCalled();
  s.getCurrent.mockRejectedValueOnce(new Error("private"));
  const stop = s.start();
  await settle();
  expect(s.errors.mock.calls).toEqual([["[SELECTION_SEARCH_FAILED]"]]);
  expect(s.addListener).not.toHaveBeenCalled();
  expect(s.onPanel).not.toHaveBeenCalled();
  expect(s.sendMessage).not.toHaveBeenCalled();
  stop();
});
