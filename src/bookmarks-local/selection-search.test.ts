import { afterEach, expect, it, vi } from "vitest";
import { t } from "../i18n";
import { CONSENT_KEY } from "./consent";
import { LIBRARY_PATH } from "./library-tab";
import { SELECTION_READY, TAKE_SELECTION } from "./selection-channel";
import { registerSelectionSearch } from "./selection-search";

function start() {
  vi.useFakeTimers();
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  let allowed = true;
  const id = "foldsby-test";
  const getURL = (path: string) => `chrome-extension://${id}/${path}`;
  const sender = {
    id,
    url: getURL(LIBRARY_PATH),
    origin: "chrome-extension://" + id,
    documentId: "panel",
  };
  const open = vi.fn(async (_options: { windowId: number }) => undefined);
  const getContexts = vi.fn(
    async ({ documentIds, contextTypes }: { documentIds?: string[]; contextTypes: string[] }) =>
      (!documentIds || documentIds[0] === "panel") && contextTypes[0] === "SIDE_PANEL"
        ? [{ windowId: -1 }]
        : [],
  );
  const sendMessage = vi.fn(async () => undefined);
  const removeAll = vi.fn((done: () => void) => done());
  const create = vi.fn((_options: chrome.contextMenus.CreateProperties, done: () => void) =>
    done(),
  );
  const clicks =
    vi.fn<
      (
        cb: (
          info: { menuItemId: string; selectionText: string },
          tab: { windowId: number },
        ) => void,
      ) => void
    >();
  const messages =
    vi.fn<
      (
        cb: (
          message: unknown,
          from: chrome.runtime.MessageSender,
          respond: (text: unknown) => void,
        ) => boolean,
      ) => void
    >();
  vi.stubGlobal("chrome", {
    contextMenus: { create, removeAll, onClicked: { addListener: clicks } },
    sidePanel: { open },
    windows: { WINDOW_ID_NONE: -1 },
    runtime: {
      id,
      getURL,
      getContexts,
      ContextType: { SIDE_PANEL: "SIDE_PANEL" },
      sendMessage,
      onMessage: { addListener: messages },
    },
    storage: { local: { get: async () => ({ [CONSENT_KEY]: allowed }) } },
  });
  const { refresh, openSearch } = registerSelectionSearch();
  const click = (selectionText: string, windowId = 4, menuItemId = "foldsby-search-selection") =>
    clicks.mock.calls[0]![0]({ menuItemId, selectionText }, { windowId });
  const take = (windowId = 4, override: chrome.runtime.MessageSender | null = {}) =>
    new Promise<unknown>((resolve) => {
      const from: chrome.runtime.MessageSender = { ...sender, ...override };
      if (override === null) delete from.documentId;
      if (!messages.mock.calls[0]![0]({ type: TAKE_SELECTION, windowId }, from, resolve))
        resolve(null);
    });
  return {
    errors,
    create,
    removeAll,
    getContexts,
    sendMessage,
    open,
    refresh,
    openSearch,
    click,
    take,
    deny: () => {
      allowed = false;
    },
  };
}
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const settle = () => vi.advanceTimersByTimeAsync(0);

it("only installs localized selection and toolbar actions after consent and removes it on withdrawal", async () => {
  const s = start();
  expect(s.create).not.toHaveBeenCalled();
  s.refresh();
  await settle();
  expect(s.create.mock.calls[0]?.[0]).toEqual({
    id: "foldsby-search-selection",
    contexts: ["selection"],
    title: t("selection_search"),
  });
  expect(s.create.mock.calls.slice(1).map(([entry]) => entry)).toEqual([
    { id: "review-names", title: t("organize_names"), contexts: ["action"] },
    { id: "group-folders", title: t("organize_groups"), contexts: ["action"] },
  ]);
  s.click("Decorator");
  s.deny();
  s.refresh();
  await settle();
  expect(s.removeAll).toHaveBeenCalledTimes(2);
  expect(s.create).toHaveBeenCalledTimes(3);
  expect(s.sendMessage).not.toHaveBeenCalled();
  expect(await s.take()).toBeNull();
});
it("opens in the click gesture, signals without text and delivers once to the originating panel", async () => {
  const s = start();
  s.click("  Decorator\nDesign   Pattern ");
  expect(s.open).toHaveBeenCalledWith({ windowId: 4 });
  await settle();
  expect(s.sendMessage.mock.calls).toEqual([[SELECTION_READY]]);
  for (const override of [
    { id: "foreign" },
    { documentId: "library" },
    { url: "https://reading.test/" },
  ])
    expect(await s.take(4, override)).toBeNull();
  expect(await s.take(5)).toBeNull();
  expect(await s.take(4, { tab: { id: 4 } as chrome.tabs.Tab })).toBeNull();
  s.getContexts.mockResolvedValueOnce([{ windowId: 5 }]);
  expect(await s.take()).toBeNull();
  // Chrome for Testing omits documentId on the side panel sender.
  const results = await Promise.all([s.take(4, null), s.take(4, null)]);
  expect(results).toEqual(["Decorator Design Pattern", null]);
});
it("survives a cold panel and a missed signal, and keeps the latest selection per window", async () => {
  const s = start();
  s.sendMessage.mockRejectedValue(new Error("no listener yet"));
  let finish!: () => void;
  s.open.mockImplementationOnce(
    () =>
      new Promise<undefined>((resolve) => {
        finish = () => resolve(undefined);
      }),
  );
  s.click("previous");
  expect(await s.take()).toBeNull();
  s.click("System Design");
  s.click("Decorator", 8);
  finish();
  await settle();
  expect(await s.take(8)).toBe("Decorator");
  expect(await s.take()).toBe("System Design");
  expect(s.sendMessage).toHaveBeenCalledTimes(2);
});
it("rejects stray events, clips a large selection, and expires unclaimed text", async () => {
  const s = start();
  s.click(" \n ");
  s.click("system", -1);
  s.click("design", 4, "unrelated");
  expect(s.open).not.toHaveBeenCalled();
  s.click("x".repeat(5000));
  await settle();
  expect(await s.take()).toBe("x".repeat(200));
  s.click("expire");
  await vi.advanceTimersByTimeAsync(15001);
  expect(await s.take()).toBeNull();
});
it("drops failed opens and rechecks consent before returning any text", async () => {
  const s = start();
  s.open.mockRejectedValueOnce(new Error("private"));
  s.click("private");
  await settle();
  expect(s.errors.mock.calls).toEqual([["[SELECTION_PANEL_FAILED]"]]);
  expect(await s.take()).toBeNull();
  s.click("private");
  await settle();
  s.deny();
  expect(await s.take()).toBeNull();
});

it.each([
  ["x".repeat(199), "😀"],
  ["x".repeat(199), "e\u0301"],
  ["x".repeat(197), "👩‍💻"],
])("keeps the last complete grapheme at the search limit (%#)", async (prefix, cluster) => {
  const s = start();
  s.click(prefix + cluster + "trailing text");
  await settle();
  expect(await s.take()).toBe(prefix);
});

it("removes direction controls and malformed text without damaging other languages", async () => {
  const s = start();
  s.click("\u202e\u200e\udc00");
  expect(s.open).not.toHaveBeenCalled();
  s.click("   मैप\n \u202e\ud800  設計  👩‍💻  ");
  await settle();
  expect(await s.take()).toBe("मैप 設計 👩‍💻");
});

it("never lets an older lookup consume a later selection", async () => {
  const s = start();
  s.click("First search");
  await settle();
  let finish!: () => void;
  s.getContexts.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve([{ windowId: 4 }]);
      }),
  );
  const previous = s.take();
  s.click("Second search");
  await settle();
  finish();
  expect(await previous).toBeNull();
  expect(await s.take()).toBe("Second search");
});

it("does not consume a request after consent is withdrawn during a context check", async () => {
  const s = start();
  s.click("First search");
  await settle();
  const previous = s.take();
  s.deny();
  await settle();
  expect(await previous).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});

it("discards pending deliveries on a consent refresh and prevents late notifications", async () => {
  const s = start();
  let finish!: () => void;
  s.open.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve(undefined);
      }),
  );
  s.click("private");
  s.refresh();
  finish();
  await settle();
  expect(s.sendMessage).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  expect(await s.take()).toBeNull();
});

it("rejects invalid window identifiers and requests from subframes", async () => {
  const s = start();
  s.click("x", 1.5);
  s.click("x", Number.POSITIVE_INFINITY);
  expect(s.open).not.toHaveBeenCalled();
  s.click("System Design");
  await settle();
  expect(await s.take(4, { frameId: 1 })).toBeNull();
  expect(await s.take(4, { origin: "https://reading.test" })).toBeNull();
  expect(await s.take()).toBe("System Design");
});

it.each(["create", "removeAll"] as const)(
  "recovers from a Chrome %s callback error on the next refresh without logging the browser error text",
  async (method) => {
    const s = start();
    function fail(done: () => void) {
      const runtime = chrome.runtime as { lastError?: chrome.runtime.LastError };
      runtime.lastError = { message: "private" };
      done();
      delete runtime.lastError;
    }
    if (method === "create") s.create.mockImplementationOnce((_options, done) => fail(done));
    else s.removeAll.mockImplementationOnce(fail);
    s.refresh();
    await settle();
    expect(s.errors.mock.calls).toEqual([["[SELECTION_MENU_FAILED]"]]);
    s.refresh();
    await settle();
    expect(s.removeAll).toHaveBeenCalledTimes(2);
    expect(s.create).toHaveBeenCalledTimes(method === "create" ? 4 : 3);
    expect(s.errors).toHaveBeenCalledOnce();
  },
);

it("uses a single side panel handoff for the address bar and context menu", async () => {
  const s = start();
  const opened = s.openSearch("  System   Design\n", 8);
  expect(s.open).toHaveBeenCalledWith({ windowId: 8 });
  expect(await opened).toBe(true);
  expect(s.sendMessage.mock.calls).toEqual([[SELECTION_READY]]);
  expect(await s.take(8)).toBe("System Design");
  expect(vi.getTimerCount()).toBe(0);
});

it("reports a failed gesture or missing consent so the caller can recover", async () => {
  const s = start();
  expect(await s.openSearch(" ", 4)).toBe(false);
  expect(await s.openSearch("private", -1)).toBe(false);
  expect(s.open).not.toHaveBeenCalled();
  s.open.mockRejectedValueOnce(new Error("private"));
  expect(await s.openSearch("private", 4)).toBe(false);
  s.deny();
  expect(await s.openSearch("private", 4)).toBe(false);
  expect(await s.take()).toBeNull();
  expect(s.sendMessage).not.toHaveBeenCalled();
  expect(s.errors.mock.calls).toEqual([["[SELECTION_PANEL_FAILED]"]]);
  expect(vi.getTimerCount()).toBe(0);
});

it("suppresses a superseded gesture failure so it cannot replace newer results", async () => {
  const s = start();
  let fail!: () => void;
  s.open.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        fail = () => reject(new Error("private"));
      }),
  );
  const prior = s.openSearch("previous", 4);
  s.click("Decorator");
  fail();
  expect(await prior).toBe(true);
  expect(await s.take()).toBe("Decorator");
  expect(s.errors).not.toHaveBeenCalled();
});
