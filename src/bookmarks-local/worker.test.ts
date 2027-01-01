import { afterEach, expect, it, vi } from "vitest";
import { BOOKMARK_DATA_KEYS } from "../lib/bookmarks/data-keys";
import type { PageCardOptions } from "./suggestions/page-contract";
import { ENABLED_KEY, POPUPS_KEY, SAVE_KEY } from "./suggestions/session";
import { LIBRARY_PATH } from "./suggestions/toolbar";

type NativeNode = chrome.bookmarks.BookmarkTreeNode;
const base = "chrome-extension://local/";
const url = "https://react.dev/hooks?private=secret";
const sender = { id: "local", tab: { id: 7 }, frameId: 0, documentId: "doc", url };

function event<Args extends unknown[] = []>() {
  const listeners: ((...args: Args) => void)[] = [];
  return {
    addListener: vi.fn((listener: (...args: Args) => void) => {
      listeners.push(listener);
    }),
    fire: (...args: Args) => listeners.forEach((listener) => listener(...args)),
  };
}

function storage() {
  const data = new Map<string, unknown>();
  const onChanged = event<[Record<string, chrome.storage.StorageChange>]>();
  return {
    data,
    onChanged,
    get: vi.fn(async (key: string) => ({ [key]: structuredClone(data.get(key)) })),
    set: vi.fn(async (entries: Record<string, unknown>) => {
      for (const [key, newValue] of Object.entries(entries)) {
        const oldValue = data.get(key);
        data.set(key, structuredClone(newValue));
        onChanged.fire({ [key]: { oldValue, newValue } });
      }
    }),
    remove: vi.fn(async (key: string) => {
      const oldValue = data.get(key);
      if (data.delete(key)) onChanged.fire({ [key]: { oldValue } });
    }),
  };
}

// The worker returns synchronously. Serialize each lock name separately and
// wait for the real storage listeners it wakes, including the toolbar refresh.
function lockQueue() {
  const tails = new Map<string, Promise<unknown>>();
  type Callback = (lock: object) => Promise<unknown>;
  return {
    request(name: string, options: Callback | { ifAvailable: true }, callback?: Callback) {
      const run = typeof options === "function" ? options : callback!;
      const result = (tails.get(name) ?? Promise.resolve()).then(() => run({ name }));
      tails.set(
        name,
        result.catch(() => undefined),
      );
      return result;
    },
    async settle() {
      let pending: Promise<unknown>[];
      do {
        pending = [...tails.values()];
        await Promise.all(pending);
      } while ([...tails.values()].some((tail, i) => pending[i] !== tail));
    },
  };
}

function port(name: string, overrides: Partial<typeof sender>) {
  return {
    name,
    sender: { ...sender, ...overrides },
    disconnect: vi.fn(),
    postMessage: vi.fn(),
    onMessage: event<[unknown]>(),
    onDisconnect: event(),
  };
}

async function start(consented = true) {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const locks = lockQueue();
  vi.stubGlobal("navigator", { locks });
  const local = storage();
  if (consented) local.data.set("foldsby.consent.v1", true);
  const onInstalled = event<[{ reason: string }]>();
  const session = storage();
  const action = {
    onClicked: event(),
    openPopup: vi.fn().mockResolvedValue(undefined),
    setBadgeText: vi.fn().mockResolvedValue(undefined),
    setPopup: vi.fn().mockResolvedValue(undefined),
    setTitle: vi.fn().mockResolvedValue(undefined),
  };
  const tab: Partial<chrome.tabs.Tab> = { ...sender.tab, url };
  const query = vi.fn(async () => [tab]);
  const onConnect = event<[ReturnType<typeof port>]>();
  const onRemoved = event();
  const executeScript = vi
    .fn<
      (injection: { args: [PageCardOptions] }) => Promise<{ documentId: string; result: boolean }[]>
    >()
    .mockResolvedValue([{ documentId: sender.documentId, result: true }]);
  const options = () => executeScript.mock.calls.at(-1)![0].args[0];
  function connect(overrides: Partial<typeof sender> = {}, token = options().token) {
    const view = port(token, overrides);
    onConnect.fire(view);
    return view;
  }
  const create = vi.fn().mockResolvedValue({ id: 11 });
  const tabsGet = vi.fn(async (id: number) => ({
    id,
    windowId: 1,
    url: base + LIBRARY_PATH,
  }));
  const tabsUpdate = vi.fn().mockResolvedValue({});
  const windowsUpdate = vi.fn().mockResolvedValue({});
  const bar: NativeNode = { id: "1", title: "Bar", parentId: "0", syncing: false };
  const react: NativeNode = { id: "2", title: "React", parentId: bar.id, syncing: false };
  const other: NativeNode = { id: "3", title: "Reading", parentId: bar.id, syncing: false };
  const nodes = [bar, react, other];
  const tree = (node: NativeNode): NativeNode => ({
    ...node,
    children: nodes.filter((item) => item.parentId === node.id).map(tree),
  });
  const snapshot = () => [tree({ id: "0", title: "", syncing: false })];
  const onMoved = event<[string, { oldParentId: string; parentId: string }]>();
  const bookmarks = {
    onImportBegan: event(),
    onImportEnded: event(),
    onCreated: event<[string, NativeNode]>(),
    onMoved,
    onChanged: event<[string]>(),
    onRemoved: event<[string, { node: NativeNode }]>(),
    getTree: vi.fn(async () => snapshot()),
    get: async (id: string) => nodes.filter((node) => node.id === id),
    move: vi.fn(async (id: string, destination: { parentId: string; index?: number }) => {
      const node = nodes.find((item) => item.id === id)!;
      const oldParentId = node.parentId!;
      node.parentId = destination.parentId;
      node.index = destination.index ?? 0;
      onMoved.fire(id, { oldParentId, parentId: node.parentId });
      return node;
    }),
  };
  const browser = {
    action,
    bookmarks,
    runtime: {
      id: sender.id,
      getURL: (path: string) => base + path,
      onConnect,
      onMessage: event(),
      onInstalled,
      onStartup: event(),
    },
    tabs: { create, query, get: tabsGet, update: tabsUpdate },
    windows: {
      onFocusChanged: event<[number]>(),
      update: windowsUpdate,
      getLastFocused: vi.fn(async () => ({ id: 1 })),
    },
    omnibox: {
      onInputStarted: event(),
      onInputCancelled: event(),
      setDefaultSuggestion: vi.fn(),
      onInputChanged: event(),
      onInputEntered: event(),
    },
    contextMenus: {
      onClicked: event<[{ menuItemId: string; selectionText?: string }]>(),
      removeAll: vi.fn((done: () => void) => done()),
      create: vi.fn((_options: chrome.contextMenus.CreateProperties, done: () => void) => done()),
    },
    commands: { onCommand: event() },
    sidePanel: { setPanelBehavior: vi.fn().mockResolvedValue(undefined), open: vi.fn() },
    permissions: { onRemoved, contains: vi.fn().mockResolvedValue(true) },
    scripting: { executeScript },
    storage: { local, session },
  };
  vi.stubGlobal("chrome", browser);
  await import("./worker");

  function save(overrides: Partial<NativeNode> = {}) {
    const node: NativeNode = {
      id: String(nodes.length + 1),
      parentId: bar.id,
      dateAdded: Date.now(),
      title: "React hooks",
      url,
      index: nodes.length,
      syncing: false,
      ...overrides,
    };
    nodes.push(node);
    bookmarks.onCreated.fire(node.id, { ...node });
    return node;
  }
  function move(node: NativeNode, folder: NativeNode) {
    const oldParentId = node.parentId!;
    node.parentId = folder.id;
    bookmarks.onMoved.fire(node.id, { oldParentId, parentId: folder.id });
  }
  function holdTree() {
    let release!: () => void;
    let started!: () => void;
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    bookmarks.getTree.mockImplementationOnce(async () => {
      started();
      await gate;
      return snapshot();
    });
    return { ready, release };
  }
  return {
    action,
    bookmarks,
    onInstalled,
    onConnect,
    onRemoved,
    menu: browser.contextMenus,
    tabsUpdate,
    executeScript,
    options,
    connect,
    tab,
    query,
    create,
    local,
    session,
    error,
    save,
    move,
    bar,
    react,
    other,
    holdTree,
    beforeCard: locks.settle,
    async settle() {
      await locks.settle();
      await vi.advanceTimersByTimeAsync(650);
      await locks.settle();
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("registers the cold worker before any native read and opens the packaged manager from the toolbar", async () => {
  const {
    action,
    bookmarks,
    local,
    session,
    onConnect,
    onRemoved,
    create,
    error,
    query,
    executeScript,
  } = await start();
  for (const e of [
    action.onClicked,
    onConnect,
    onRemoved,
    local.onChanged,
    session.onChanged,
    bookmarks.onImportBegan,
    bookmarks.onImportEnded,
    bookmarks.onCreated,
    bookmarks.onChanged,
    bookmarks.onMoved,
    bookmarks.onRemoved,
  ])
    expect(e.addListener).toHaveBeenCalledOnce();
  expect(local.get).not.toHaveBeenCalled();
  expect(session.get).not.toHaveBeenCalled();
  expect(bookmarks.getTree).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
  expect(executeScript).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  action.onClicked.fire();
  await vi.waitFor(() =>
    expect(create).toHaveBeenCalledExactlyOnceWith({ url: base + LIBRARY_PATH }),
  );
  action.onClicked.fire();
  await Promise.resolve();
  expect(create).toHaveBeenCalledOnce();
  session.data.delete("bookmarks.libraryTabId");
  const reason = new Error("Browser unavailable");
  create.mockRejectedValueOnce(reason);
  action.onClicked.fire();
  await vi.waitFor(() => expect(error).toHaveBeenCalledWith("[BOOKMARKS_OPEN_FAILED]", reason));
});

it("keeps toolbar review without injection or navigation when Chrome withholds the URL", async () => {
  const {
    save,
    action,
    local,
    session,
    tab,
    query,
    executeScript,
    create,
    bookmarks,
    settle,
    error,
  } = await start();
  delete tab.url;
  const link = save();
  await settle();
  expect(session.data.get(SAVE_KEY)).toMatchObject({
    id: link.id,
    proposal: { id: "2", path: "Bar / React" },
  });
  expect(action.setBadgeText).toHaveBeenCalledWith({ text: "1" });
  expect(action.setPopup).toHaveBeenCalledWith({ popup: LIBRARY_PATH + "?review" });
  expect(query).toHaveBeenCalledExactlyOnceWith({ active: true, lastFocusedWindow: true });
  expect(executeScript).not.toHaveBeenCalled();
  expect(action.openPopup).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(bookmarks.move).not.toHaveBeenCalled();
  expect(local.set).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
});

it.each([
  { url: "https://react.dev/hooks" },
  { pendingUrl: "https://react.dev/next" },
  { incognito: true },
])("skips a tab with %o and leaves the badge available", async (change) => {
  const { save, tab, action, executeScript, settle } = await start();
  Object.assign(tab, change);
  save();
  await settle();
  expect(executeScript).not.toHaveBeenCalled();
  expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: "1" });
});

it("injects only into the matching top frame and accepts one reviewed move followed by Undo", async () => {
  const { save, action, executeScript, connect, other, bookmarks, create, local, session, settle } =
    await start();
  const link = save();
  await settle();
  expect(executeScript).toHaveBeenCalledExactlyOnceWith({
    target: { tabId: sender.tab.id, frameIds: [0] },
    world: "ISOLATED",
    func: expect.any(Function),
    args: [
      expect.objectContaining({
        url,
        title: link.title,
        proposedId: "2",
        folders: [
          { id: "2", path: "Bar / React" },
          { id: "3", path: "Bar / Reading" },
        ],
      }),
    ],
  });
  const view = connect();
  expect(bookmarks.move).not.toHaveBeenCalled();
  view.onMessage.fire({ kind: "move", id: other.id });
  view.onMessage.fire({ kind: "move", id: "2" });
  await settle();
  expect(bookmarks.move).toHaveBeenCalledOnce();
  expect(link.parentId).toBe(other.id);
  expect(session.data.has(SAVE_KEY)).toBe(false);
  expect(view.postMessage).toHaveBeenCalledExactlyOnceWith({
    kind: "done",
    message: "Moved to Reading",
  });
  expect(view.disconnect).not.toHaveBeenCalled();
  expect(local.data.get(BOOKMARK_DATA_KEYS.rules)).toContainEqual(
    expect.objectContaining({ folderName: other.title, taught: true }),
  );
  view.onMessage.fire({ kind: "undo" });
  await settle();
  expect(link.parentId).toBe("1");
  expect(local.data.get(BOOKMARK_DATA_KEYS.rules)).toEqual([]);
  expect(view.disconnect).toHaveBeenCalledOnce();
  expect(action.openPopup).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});

it("binds one card to its extension, token, tab, frame, document and saved URL", async () => {
  const { save, connect, session, settle } = await start();
  save();
  await settle();
  for (const invalid of [
    { id: "different-extension" },
    { tab: { id: 8 } },
    { frameId: 1 },
    { documentId: "" },
    { documentId: "other-doc" },
    { url: "https://react.dev/hooks" },
  ]) {
    const rejected = connect(invalid);
    expect(rejected.disconnect).toHaveBeenCalledOnce();
    expect(rejected.onMessage.addListener).not.toHaveBeenCalled();
  }
  expect(connect({}, "wrong-token").disconnect).toHaveBeenCalledOnce();
  const valid = connect();
  expect(connect().disconnect).toHaveBeenCalledOnce();
  valid.onMessage.fire({ kind: "dismiss" });
  await settle();
  expect(session.data.has(SAVE_KEY)).toBe(false);
  expect(valid.disconnect).toHaveBeenCalledOnce();
});

it("waits for the injection result and disconnects an early port from another document", async () => {
  const { save, connect, executeScript, bookmarks, session, settle } = await start();
  let early!: ReturnType<typeof port>;
  executeScript.mockImplementationOnce(async () => {
    early = connect({ documentId: "previous-document" });
    early.onMessage.fire({ kind: "move", id: "2" });
    return [{ documentId: sender.documentId, result: true }];
  });
  save();
  await settle();
  expect(early.disconnect).toHaveBeenCalledOnce();
  expect(bookmarks.move).not.toHaveBeenCalled();
  expect(session.data.has(SAVE_KEY)).toBe(true);
});

it.each([
  { kind: "move", id: "2", extra: true },
  { kind: "move", id: "unreviewed" },
  { kind: "dismiss", id: "2" },
  { kind: "undo" },
])("disconnects an invalid card action %o without changing the review", async (message) => {
  const { save, connect, session, bookmarks, local, settle } = await start();
  save();
  await settle();
  const view = connect();
  view.onMessage.fire(message);
  await settle();
  expect(view.disconnect).toHaveBeenCalledOnce();
  expect(session.data.has(SAVE_KEY)).toBe(true);
  expect(bookmarks.move).not.toHaveBeenCalled();
  expect(local.set).not.toHaveBeenCalled();
});

it("rechecks the active tab before accepting an otherwise valid move", async () => {
  const { save, connect, tab, session, bookmarks, settle } = await start();
  save();
  await settle();
  const view = connect();
  tab.id = 8;
  view.onMessage.fire({ kind: "move", id: "2" });
  await settle();
  expect(view.disconnect).toHaveBeenCalledOnce();
  expect(session.data.has(SAVE_KEY)).toBe(true);
  expect(bookmarks.move).not.toHaveBeenCalled();
});

it("rejects old tokens and queued actions even when a newer save has the same URL", async () => {
  const { save, connect, options, bookmarks, session, settle } = await start();
  save();
  await settle();
  const previous = options().token;
  const stale = connect();
  const latest = save();
  await settle();
  expect(stale.disconnect).toHaveBeenCalledOnce();
  expect(options().token).not.toBe(previous);
  expect(connect({}, previous).disconnect).toHaveBeenCalledOnce();
  stale.onMessage.fire({ kind: "move", id: "2" });
  const live = connect();
  live.onDisconnect.fire();
  live.onMessage.fire({ kind: "dismiss" });
  await settle();
  expect(bookmarks.move).not.toHaveBeenCalled();
  expect(session.data.get(SAVE_KEY)).toMatchObject({ id: latest.id });
});

it("mutes live and future cards independently of toolbar suggestions", async () => {
  const { save, connect, action, executeScript, settle, local } = await start();
  save();
  await settle();
  const view = connect();
  await local.set({ [POPUPS_KEY]: false });
  await settle();
  expect(view.disconnect).toHaveBeenCalledOnce();
  const link = save();
  await settle();
  expect(executeScript).toHaveBeenCalledOnce();
  expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: "1" });
  expect(link.parentId).toBe("1");
});

it("cancels pending and live cards when site access is removed", async () => {
  const { save, connect, onRemoved, executeScript, beforeCard, action, settle } = await start();
  save();
  await beforeCard();
  onRemoved.fire();
  await settle();
  expect(executeScript).not.toHaveBeenCalled();
  save();
  await settle();
  const view = connect();
  onRemoved.fire();
  expect(view.disconnect).toHaveBeenCalledOnce();
  expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: "1" });
});

it("shows a card when a title edit finds a match, then retires it if the match vanishes", async () => {
  const { save, executeScript, connect, tab, bookmarks, settle } = await start();
  tab.url = "https://typescript.test/work";
  const link = save({ url: tab.url, title: "A form" });
  await settle();
  expect(executeScript).not.toHaveBeenCalled();
  link.title = "React form hooks";
  bookmarks.onChanged.fire(link.id);
  await settle();
  expect(executeScript).toHaveBeenCalledOnce();
  const view = connect({ url: tab.url });
  link.title = "A form";
  bookmarks.onChanged.fire(link.id);
  await settle();
  expect(view.disconnect).toHaveBeenCalledOnce();
});

it("cancels pending work when an import starts, skips imports and resumes on a normal save", async () => {
  const { save, holdTree, bookmarks, session, settle } = await start();
  const gate = holdTree();
  save();
  await gate.ready;
  bookmarks.onImportBegan.fire();
  save();
  bookmarks.onImportEnded.fire();
  gate.release();
  await settle();
  expect(bookmarks.getTree).toHaveBeenCalledOnce();
  expect(session.set).not.toHaveBeenCalled();
  const next = save();
  await settle();
  expect(session.data.get(SAVE_KEY)).toMatchObject({ id: next.id });
});

it("only publishes the newest save when an older tree read is still in flight", async () => {
  const { save, holdTree, session, settle } = await start();
  const gate = holdTree();
  save();
  await gate.ready;
  const newer = save({ url: "https://react.dev/state" });
  gate.release();
  await settle();
  expect(session.set).toHaveBeenCalledOnce();
  expect(session.data.get(SAVE_KEY)).toMatchObject({ id: newer.id });
});

it("learns the user's immediate native folder choice once, even during the first tree read", async () => {
  const { save, holdTree, move, other, react, local, session, settle, error } = await start();
  const gate = holdTree();
  const link = save();
  await gate.ready;
  move(link, other);
  gate.release();
  await settle();
  expect(error).not.toHaveBeenCalled();
  expect(session.data.has(SAVE_KEY)).toBe(false);
  expect(local.data.get(BOOKMARK_DATA_KEYS.rules)).toContainEqual(
    expect.objectContaining({ folderName: other.title, taught: true }),
  );
  move(link, react);
  await settle();
  expect(local.set).toHaveBeenCalledOnce();
});

it("ignores a same-folder reorder and a late correction outside the learning window", async () => {
  const { save, move, bar, other, local, session, settle } = await start();
  const link = save();
  await settle();
  move(link, bar);
  await settle();
  expect(session.data.has(SAVE_KEY)).toBe(true);
  vi.spyOn(Date, "now").mockReturnValue(link.dateAdded! + 121_000);
  move(link, other);
  await settle();
  expect(session.data.has(SAVE_KEY)).toBe(false);
  expect(local.set).not.toHaveBeenCalled();
});

it("clears pending suggestions on disable and skips further saves and corrections", async () => {
  const { save, move, connect, other, local, session, action, bookmarks, settle } = await start();
  const link = save();
  await settle();
  expect(session.data.has(SAVE_KEY)).toBe(true);
  const view = connect();
  await local.set({ [ENABLED_KEY]: false });
  await settle();
  expect(session.data.has(SAVE_KEY)).toBe(false);
  expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: "" });
  expect(view.disconnect).toHaveBeenCalledOnce();
  bookmarks.getTree.mockClear();
  move(link, other);
  save();
  await settle();
  expect(bookmarks.getTree).not.toHaveBeenCalled();
  expect(local.data.has(BOOKMARK_DATA_KEYS.rules)).toBe(false);
  expect(session.data.has(SAVE_KEY)).toBe(false);
});

it("skips private addresses, managed entries and historical imports without reading the tree", async () => {
  const { save, bookmarks, session, settle } = await start();
  save({ url: "http://localhost/secret" });
  save({ unmodifiable: "managed" });
  save({ dateAdded: Date.now() - 600_000 });
  await settle();
  expect(bookmarks.getTree).not.toHaveBeenCalled();
  expect(session.set).not.toHaveBeenCalled();
});

it("invalidates a proposal when its URL or destination changes", async () => {
  const { save, session, react, bookmarks, settle, action } = await start();
  const first = save();
  await settle();
  expect(session.data.has(SAVE_KEY)).toBe(true);
  first.url = "https://new.test/changed";
  bookmarks.onChanged.fire(first.id);
  await settle();
  expect(session.data.has(SAVE_KEY)).toBe(false);
  const second = save();
  await settle();
  expect(session.data.get(SAVE_KEY)).toMatchObject({ id: second.id, proposal: { id: react.id } });
  react.title = "Different";
  bookmarks.onChanged.fire(react.id);
  await settle();
  expect(session.data.has(SAVE_KEY)).toBe(false);
  expect(action.setPopup).toHaveBeenLastCalledWith({ popup: "" });
});

it("keeps the review when Chrome cannot report the active tab", async () => {
  const { save, session, action, query, executeScript, error, settle } = await start();
  const reason = new Error("Tabs unavailable");
  query.mockRejectedValueOnce(reason);
  const link = save();
  await settle();
  expect(error).toHaveBeenCalledWith("[BOOKMARKS_SUGGEST_FAILED]", reason);
  expect(executeScript).not.toHaveBeenCalled();
  expect(session.data.get(SAVE_KEY)).toMatchObject({ id: link.id });
  expect(action.setPopup).toHaveBeenCalledWith({ popup: LIBRARY_PATH + "?review" });
});

it("reports native read failure and still handles the next event", async () => {
  const { save, bookmarks, session, error, settle } = await start();
  const failure = new Error("Tree unavailable");
  bookmarks.getTree.mockRejectedValueOnce(failure);
  save();
  await settle();
  expect(error).toHaveBeenCalledWith("[BOOKMARKS_SUGGEST_FAILED]", failure);
  expect(session.set).not.toHaveBeenCalled();
  const next = save();
  await settle();
  expect(session.data.get(SAVE_KEY)).toMatchObject({ id: next.id });
});

it("preserves the latest review when deleting an unrelated folder", async () => {
  const { save, settle, other, session, bookmarks } = await start();
  const link = save();
  await settle();
  bookmarks.onRemoved.fire(other.id, { node: other });
  await settle();
  expect(session.data.get(SAVE_KEY)).toMatchObject({ id: link.id, proposal: { id: "2" } });
});

it("withdraws a stale path if the parent of a proposed folder is renamed", async () => {
  const { save, react, other, bookmarks, action, session, settle } = await start();
  react.parentId = other.id;
  save();
  await settle();
  expect(session.data.get(SAVE_KEY)).toMatchObject({ proposal: { path: "Bar / Reading / React" } });
  other.title = "New parent";
  bookmarks.onChanged.fire(other.id);
  await settle();
  expect(session.data.has(SAVE_KEY)).toBe(false);
  expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: "" });
});

it("coalesces rapid saves and cancels a card when Chrome finishes in another folder", async () => {
  const { save, beforeCard, options, tab, executeScript, move, other, settle } = await start();
  save();
  await beforeCard();
  await vi.advanceTimersByTimeAsync(400);
  tab.url = "https://react.dev/learn/state";
  const latest = save({ url: tab.url });
  await beforeCard();
  await vi.advanceTimersByTimeAsync(300);
  expect(executeScript).not.toHaveBeenCalled();
  await settle();
  expect(executeScript).toHaveBeenCalledOnce();
  expect(options().url).toBe(latest.url);
  tab.url = "https://react.dev/learn/render";
  const corrected = save({ url: tab.url });
  await beforeCard();
  move(corrected, other);
  await settle();
  expect(executeScript).toHaveBeenCalledOnce();
});

it("preserves review without opening a tab or popup when Chrome denies injection", async () => {
  const { save, session, action, executeScript, connect, create, settle } = await start();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  executeScript.mockRejectedValueOnce(new Error("Access denied for " + url));
  const link = save();
  await settle();
  expect(warn).toHaveBeenCalledExactlyOnceWith("[BOOKMARKS_CARD_UNAVAILABLE]");
  expect(connect().disconnect).toHaveBeenCalledOnce();
  expect(session.data.get(SAVE_KEY)).toMatchObject({ id: link.id });
  expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: "1" });
  expect(action.openPopup).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});

it("protects the previous Undo until the user explicitly replaces it on a subsequent save", async () => {
  const { save, connect, options, settle, react, bookmarks, executeScript } = await start();
  const first = save();
  await settle();
  const prior = connect();
  prior.onMessage.fire({ kind: "move", id: react.id });
  await settle();
  const second = save({ title: "React components" });
  await settle();
  expect(executeScript).toHaveBeenCalledTimes(2);
  expect(options().labels).toMatchObject({ replace: expect.stringContaining("Undo") });
  expect(JSON.stringify(options())).not.toContain(first.title);
  const latest = connect();
  latest.onMessage.fire({ kind: "move", id: react.id });
  await settle();
  expect(latest.disconnect).toHaveBeenCalledOnce();
  expect(bookmarks.move).toHaveBeenCalledOnce();
  expect(second.parentId).toBe("1");
});

it("requests consent on install and ignores new saves until the user agrees", async () => {
  const { onInstalled, create, save, bookmarks, session, local, executeScript, settle } =
    await start(false);
  onInstalled.fire({ reason: "install" });
  await settle();
  await vi.waitFor(() =>
    expect(create).toHaveBeenCalledExactlyOnceWith({ url: base + LIBRARY_PATH }),
  );
  save();
  await settle();
  expect(bookmarks.getTree).not.toHaveBeenCalled();
  expect(session.data.has(SAVE_KEY)).toBe(false);
  expect(executeScript).not.toHaveBeenCalled();
  await local.set({ "foldsby.consent.v1": true });
  onInstalled.fire({ reason: "update" });
  save();
  await settle();
  expect(create).toHaveBeenCalledOnce();
  expect(bookmarks.getTree).toHaveBeenCalled();
  expect(executeScript).toHaveBeenCalledOnce();
});
it("keeps all bookmark processing off when the consent value is invalid", async () => {
  const { local, save, settle, bookmarks, session } = await start();
  local.data.set("foldsby.consent.v1", "yes");
  save();
  await settle();
  expect(bookmarks.getTree).not.toHaveBeenCalled();
  expect(session.set).not.toHaveBeenCalled();
});

it.each([false, true])("suppresses an actual burst of saves, syncing=%s", async (syncing) => {
  const { save, session, action, settle, bookmarks } = await start();
  for (let i = 0; i < 8; i++)
    save({ url: "https://sync.test/" + i, title: "React hooks", syncing });
  await settle();
  expect(bookmarks.getTree).not.toHaveBeenCalled();

  expect(session.data.has(SAVE_KEY)).toBe(false);
  expect(action.setBadgeText).not.toHaveBeenCalledWith({ text: "1" });
});

it("invalidates an outstanding card when the local consent choice is cleared", async () => {
  const { local, save, settle, connect, bookmarks, session, action } = await start();
  save();
  await settle();
  const view = connect();
  await local.remove("foldsby.consent.v1");
  view.onMessage.fire({ kind: "move", id: "2" });
  await settle();
  expect(view.disconnect).toHaveBeenCalledOnce();
  expect(bookmarks.move).not.toHaveBeenCalled();
  expect(session.data.has(SAVE_KEY)).toBe(false);
  expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: "" });
});

it.each([false, true])(
  "suggests a folder for a single save in its own storage scope, syncing=%s",
  async (syncing) => {
    const { save, bar, react, other, session, bookmarks, executeScript, settle } = await start();
    for (const folder of [bar, react, other]) folder.syncing = syncing;
    const link = save({ syncing });
    await settle();
    expect(bookmarks.getTree).toHaveBeenCalled();
    expect(session.data.get(SAVE_KEY)).toMatchObject({
      id: link.id,
      proposal: { id: "2", path: "Bar / React" },
    });
    expect(executeScript).toHaveBeenCalledOnce();
  },
);

it("clears a burst once and resumes normal saves after the burst window", async () => {
  const { save, session, settle, bookmarks } = await start();
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.now());
  for (let i = 0; i < 50; ++i) save({ url: "https://sync.test/page/" + i });
  await settle();
  expect(bookmarks.getTree).not.toHaveBeenCalled();
  expect(session.remove).toHaveBeenCalledExactlyOnceWith(SAVE_KEY);
  now.mockReturnValue(Date.now() + 1001);
  const next = save();
  await settle();
  expect(session.data.get(SAVE_KEY)).toMatchObject({ id: next.id });
});

it("refreshes Chrome's toolbar and selection commands on install, consent, withdrawal and re-grant", async () => {
  const { menu, local, onInstalled, settle } = await start(false);
  onInstalled.fire({ reason: "update" });
  await settle();
  expect(menu.create).not.toHaveBeenCalled();
  await local.set({ "foldsby.consent.v1": true });
  await settle();
  expect(menu.create).toHaveBeenCalledTimes(3);
  await local.remove("foldsby.consent.v1");
  await settle();
  expect(menu.removeAll).toHaveBeenCalledTimes(3);
  expect(menu.create).toHaveBeenCalledTimes(3);
  await local.set({ "foldsby.consent.v1": true });
  await settle();
  expect(menu.create).toHaveBeenCalledTimes(6);
  expect(menu.onClicked.addListener).toHaveBeenCalledOnce();
});

it("launches folder previews from Chrome without sharing page text or reading bookmarks in the worker", async () => {
  const { menu, local, create, tabsUpdate, bookmarks, settle } = await start();
  menu.onClicked.fire({ menuItemId: "review-names", selectionText: "private" });
  await settle();
  expect(create).toHaveBeenCalledExactlyOnceWith({ url: base + LIBRARY_PATH + "#review-names" });
  menu.onClicked.fire({ menuItemId: "group-folders" });
  await settle();
  expect(tabsUpdate).toHaveBeenCalledExactlyOnceWith(11, {
    active: true,
    url: base + LIBRARY_PATH + "#group-folders",
  });
  await local.remove("foldsby.consent.v1");
  menu.onClicked.fire({ menuItemId: "review-names" });
  await settle();
  expect(tabsUpdate).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledOnce();
  expect(bookmarks.getTree).not.toHaveBeenCalled();
});
