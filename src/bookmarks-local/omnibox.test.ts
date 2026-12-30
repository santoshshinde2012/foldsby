import { afterEach, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import { invalidateLibraryQuery } from "./library-query";
import { LIBRARY_PATH } from "./library-tab";
import { escapeXml, openOmniboxResult, registerOmnibox, suggestOmnibox } from "./omnibox";

const decorator = {
  id: "3",
  title: "Decorator Design Pattern",
  url: "https://sourcemaking.com/design_patterns/decorator",
  parentId: "1",
};

const tree = [
  {
    id: "0",
    title: "",
    children: [
      {
        id: "1",
        title: "Bar",
        parentId: "0",
        children: [
          {
            id: "2",
            title: "React hooks",
            url: "https://react.dev/hooks",
            parentId: "1",
          },
          decorator,
          { ...decorator, id: "4" },
          {
            ...decorator,
            id: "5",
            title: "Observer Design Pattern",
            url: "https://example.org/observer",
          },
          { ...decorator, id: "6", url: "javascript:alert(1)" },
        ],
      },
    ],
  },
];

function event<Args extends unknown[] = []>() {
  const addListener = vi.fn<(listener: (...args: Args) => void) => void>();
  return { addListener, fire: (...args: Args) => addListener.mock.calls[0]![0](...args) };
}

function stubLibrary(consented: boolean) {
  const store = new Map<string, unknown>([
    ["foldsby.consent.v1", consented],
    [
      "bookmarks.knowledge",
      [{ bookmarkId: "2", url: "https://react.dev/hooks", note: "hooks notebook" }],
    ],
    ["bookmarks.tags", [{ bookmarkId: "2", url: "https://react.dev/hooks", tags: ["frontend"] }]],
  ]);
  vi.stubGlobal("navigator", {
    locks: { request: async (_name: string, fn: () => Promise<unknown>) => fn() },
  });
  const api = {
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: store.get(key) })),
      },
      session: { get: async () => ({}) },
    },
    windows: { onFocusChanged: event<[number]>(), getLastFocused: vi.fn(async () => ({ id: 42 })) },
    bookmarks: {
      getTree: vi.fn(async () => tree),
      get: vi.fn(async (id: string) =>
        tree[0]!.children[0]!.children.filter((node) => node.id === id),
      ),
    },
    tabs: {
      create: vi.fn(async () => ({})),
      query: async () => [{ id: 7 }],
      update: vi.fn(async () => ({})),
    },
    omnibox: {
      setDefaultSuggestion: vi.fn(async (_default: chrome.omnibox.DefaultSuggestResult) => {}),
      onInputStarted: event(),
      onInputChanged: event<[string, (results: chrome.omnibox.SuggestResult[]) => void]>(),
      onInputCancelled: event(),
      onInputEntered: event<[string, "currentTab"]>(),
    },
    runtime: { getURL: (path: string) => "chrome-extension://local/" + path },
  };
  vi.stubGlobal("chrome", api);
  return api;
}

afterEach(() => {
  invalidateLibraryQuery();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("suggests matching bookmarks for the omnibox", async () => {
  stubLibrary(true);
  const suggestions = await suggestOmnibox("react");
  expect(suggestions[0]?.content).toBe("https://react.dev/hooks");
});

it("searches notes and tags through the cached library query", async () => {
  stubLibrary(true);
  expect((await suggestOmnibox("notebook"))[0]?.content).toBe("https://react.dev/hooks");
  expect((await suggestOmnibox("frontend"))[0]?.content).toBe("https://react.dev/hooks");
});

it("escapes apostrophes in omnibox descriptions", () => {
  expect(escapeXml("O'Reilly")).toBe("O&apos;Reilly");
});

it("deduplicates safe links and highlights the selected words in the native rows", async () => {
  stubLibrary(true);
  const results = await suggestOmnibox("Decorator Design Pattern");
  expect(results).toHaveLength(1);
  expect(results[0]?.content).toBe(decorator.url);
  expect(results[0]?.description).toContain(
    "<match>Decorator</match> <match>Design</match> <match>Pattern</match>",
  );
  expect(results[0]?.description).toContain("Bar");
  expect(results[0]?.description).toContain("sourcemaking.com");
});

it("escapes raw bookmark data without treating markup, entities or controls as highlights", async () => {
  const { bookmarks } = stubLibrary(true);
  const custom = structuredClone(tree);
  const folder = custom[0]!.children[0]!;
  folder.title = '<Dev> & "Tools"';
  folder.children[1]!.title = "Decorator\u0000\n\u202E & <url> amp \uD800 🔖";
  bookmarks.getTree.mockResolvedValue(custom);
  const [first] = await suggestOmnibox("amp");
  expect(first?.description).toContain("Decorator &amp; &lt;url&gt; <match>amp</match> 🔖");
  expect(first?.description).toContain("&lt;Dev&gt; &amp; &quot;Tools&quot;");
});

it("never reads or opens bookmarks before consent, even on an exact URL", async () => {
  const { bookmarks, tabs } = stubLibrary(false);
  expect(await suggestOmnibox("react")).toEqual([]);
  await openOmniboxResult(decorator.url);
  expect(bookmarks.getTree).not.toHaveBeenCalled();
  expect(tabs.create).toHaveBeenCalledWith({ url: chrome.runtime.getURL(LIBRARY_PATH) });
});

it("keeps long titles readable and prevents Chrome from substituting the input into bookmark text", async () => {
  const { bookmarks } = stubLibrary(true);
  const custom = structuredClone(tree);
  custom[0]!.children[0]!.children[1]!.title = "Placeholder %s " + "🔖".repeat(250);
  bookmarks.getTree.mockResolvedValue(custom);
  const [row] = await suggestOmnibox("placeholder");
  expect(row?.description).not.toContain("%s");
  expect(row?.description).toContain("…");
  expect(row?.description).toContain("sourcemaking.com");
  expect(row?.description).not.toMatch(/\p{Cs}/u);
});

it("keeps collection: in the search engine and only opens saved destinations", async () => {
  const { tabs } = stubLibrary(true);
  const [best] = await suggestOmnibox("collection:Bar");
  expect(best?.content).toBe("https://react.dev/hooks");
  await openOmniboxResult("collection:Bar", "currentTab");
  expect(tabs.update).toHaveBeenCalledWith(7, { url: best!.content });
});

it.each([
  "   ",
  "unknownqueryxyz",
  "https://unbookmarked.example/?private=search",
  "javascript:alert(1)",
])("keeps unmatched input %s local and never opens a recent or arbitrary URL", async (input) => {
  const { tabs } = stubLibrary(true);
  expect(await suggestOmnibox(input)).toEqual([]);
  await openOmniboxResult(input, "currentTab");
  expect(tabs.update).not.toHaveBeenCalled();
  expect(tabs.create).toHaveBeenCalledWith({ url: chrome.runtime.getURL(LIBRARY_PATH) });
});

it("opens a selected omnibox URL in a new foreground tab by default", async () => {
  const {
    tabs: { create },
  } = stubLibrary(true);
  await openOmniboxResult("https://react.dev/hooks");
  expect(create).toHaveBeenCalledWith({ url: "https://react.dev/hooks", active: true });
});

it("respects omnibox disposition", async () => {
  const {
    tabs: { create, update },
  } = stubLibrary(true);
  await openOmniboxResult("https://react.dev/hooks", "currentTab");
  expect(update).toHaveBeenCalledWith(7, { url: "https://react.dev/hooks" });
  await openOmniboxResult("https://react.dev/hooks", "newBackgroundTab");
  expect(create).toHaveBeenCalledWith({ url: "https://react.dev/hooks", active: false });
});

it("promotes the best result to the first native row once and opens that same page on Enter", async () => {
  const { omnibox, tabs } = stubLibrary(true);
  const [best, ...rest] = await suggestOmnibox("design pattern");
  expect(rest).toHaveLength(1);
  registerOmnibox(vi.fn(async () => false));
  omnibox.onInputStarted.fire();
  expect(omnibox.setDefaultSuggestion).toHaveBeenCalledWith({ description: t("omnibox_hint") });
  const suggest = vi.fn();
  omnibox.onInputChanged.fire("design pattern", suggest);
  await vi.waitFor(() =>
    expect(suggest).toHaveBeenCalledWith([
      ...rest,
      { content: "? design pattern", description: t("omnibox_review") },
    ]),
  );
  expect(omnibox.setDefaultSuggestion).toHaveBeenLastCalledWith({ description: best!.description });
  expect(tabs.update).not.toHaveBeenCalled();
  omnibox.onInputEntered.fire("design pattern", "currentTab");
  await vi.waitFor(() => expect(tabs.update).toHaveBeenCalledWith(7, { url: best!.content }));
  expect(omnibox.setDefaultSuggestion).toHaveBeenLastCalledWith({ description: t("omnibox_hint") });
});

it("clears the previous title when there are no matches and when the field is cleared", async () => {
  const { omnibox } = stubLibrary(true);
  registerOmnibox(vi.fn(async () => false));
  for (const [input, key] of [
    ["zzzznone", "omnibox_empty"],
    ["", "omnibox_hint"],
  ] as const) {
    const suggest = vi.fn();
    omnibox.onInputChanged.fire(input, suggest);
    await vi.waitFor(() => expect(suggest).toHaveBeenCalledWith([]));
    expect(omnibox.setDefaultSuggestion).toHaveBeenLastCalledWith({ description: t(key) });
  }
});

it("keeps the first match discoverable if Chrome rejects the default row", async () => {
  const { omnibox } = stubLibrary(true);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  omnibox.setDefaultSuggestion.mockRejectedValueOnce(new Error("private value"));
  registerOmnibox(vi.fn(async () => false));
  const suggest = vi.fn();
  omnibox.onInputChanged.fire("decorator", suggest);
  await vi.waitFor(() =>
    expect(suggest).toHaveBeenCalledWith([expect.objectContaining({ content: decorator.url })]),
  );
  expect(log).toHaveBeenCalledWith("[BOOKMARKS_OMNIBOX_DEFAULT_FAILED]");
});

it("replaces stale results with a localized read error and recovers on the next keystroke", async () => {
  const { omnibox, bookmarks } = stubLibrary(true);
  bookmarks.getTree.mockRejectedValueOnce(new Error("unavailable"));
  registerOmnibox(vi.fn(async () => false));
  const suggest = vi.fn();
  omnibox.onInputChanged.fire("design", suggest);
  await vi.waitFor(() => expect(suggest).toHaveBeenCalledWith([]));
  expect(omnibox.setDefaultSuggestion).toHaveBeenLastCalledWith({
    description: t("bookmarks_error_title"),
  });
  omnibox.onInputChanged.fire("design pattern", suggest);
  await vi.waitFor(() => expect(suggest).toHaveBeenCalledTimes(2));
  expect(omnibox.setDefaultSuggestion).toHaveBeenLastCalledWith({
    description: expect.stringContaining("<match>Design</match>"),
  });
});

it("clears the private title even if Chrome finishes writing it after cancellation", async () => {
  const { omnibox } = stubLibrary(true);
  let release!: () => void;
  let displayed = "";
  omnibox.setDefaultSuggestion
    .mockImplementationOnce(async ({ description }) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      displayed = description;
    })
    .mockImplementation(async ({ description }) => {
      displayed = description;
    });
  registerOmnibox(vi.fn(async () => false));
  const suggest = vi.fn();
  omnibox.onInputChanged.fire("decorator", suggest);
  await vi.waitFor(() => expect(omnibox.setDefaultSuggestion).toHaveBeenCalled());
  omnibox.onInputCancelled.fire();
  release();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(displayed).toBe(t("omnibox_hint"));
  expect(suggest).not.toHaveBeenCalled();
});

it.each(["typing", "cancel", "enter"])(
  "drops a pending lookup after %s and never overwrites the active row",
  async (action) => {
    const { omnibox, storage } = stubLibrary(true);
    let release!: () => void;
    storage.local.get.mockImplementationOnce(async (key) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return { [key]: true };
    });
    registerOmnibox(vi.fn(async () => false));
    const stale = vi.fn();
    omnibox.onInputChanged.fire("react", stale);
    const current = vi.fn();
    if (action === "typing") {
      omnibox.onInputChanged.fire("decorator", current);
      await vi.waitFor(() => expect(current).toHaveBeenCalled());
    } else if (action === "cancel") omnibox.onInputCancelled.fire();
    else omnibox.onInputEntered.fire("decorator", "currentTab");
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(stale).not.toHaveBeenCalled();
    expect(omnibox.setDefaultSuggestion).toHaveBeenCalledTimes(1);
    expect(omnibox.setDefaultSuggestion).toHaveBeenLastCalledWith({
      description:
        action === "typing"
          ? expect.stringContaining("<match>Decorator</match>")
          : t("omnibox_hint"),
    });
  },
);

it("offers all matches in the same window without putting the query in a URL", async () => {
  const { omnibox, tabs } = stubLibrary(true);
  const searchPanel = vi.fn(async () => true);
  registerOmnibox(searchPanel);
  omnibox.onInputStarted.fire();
  const suggest = vi.fn();
  omnibox.onInputChanged.fire("design pattern", suggest);
  await vi.waitFor(() => expect(suggest).toHaveBeenCalled());
  const rows: chrome.omnibox.SuggestResult[] = suggest.mock.calls[0]![0];
  const review = rows.find((row) => row.content === "? design pattern");
  expect(review).toBeDefined();
  omnibox.onInputEntered.fire(review!.content, "currentTab");
  await vi.waitFor(() => expect(searchPanel).toHaveBeenCalledWith("design pattern", 42));
  expect(tabs.update).not.toHaveBeenCalled();
  expect(tabs.create).not.toHaveBeenCalled();
});

it("keeps the unsuccessful term available for editing instead of navigating", async () => {
  const { omnibox, tabs } = stubLibrary(true);
  const searchPanel = vi.fn(async () => true);
  registerOmnibox(searchPanel);
  const suggest = vi.fn();
  omnibox.onInputChanged.fire("missingneedle", suggest);
  await vi.waitFor(() => expect(suggest).toHaveBeenCalled());
  omnibox.onInputEntered.fire("missingneedle", "currentTab");
  await vi.waitFor(() => expect(searchPanel).toHaveBeenCalledWith("missingneedle", 42));
  expect(tabs.create).not.toHaveBeenCalled();
  expect(tabs.update).not.toHaveBeenCalled();
});

it("does not silently substitute the next match if the displayed bookmark disappears", async () => {
  const { omnibox, bookmarks, tabs } = stubLibrary(true);
  const searchPanel = vi.fn(async () => true);
  registerOmnibox(searchPanel);
  const suggest = vi.fn();
  omnibox.onInputChanged.fire("design pattern", suggest);
  await vi.waitFor(() => expect(suggest).toHaveBeenCalled());
  const updated = structuredClone(tree);
  updated[0]!.children[0]!.children = updated[0]!.children[0]!.children.filter(
    (n) => n.url !== decorator.url,
  );
  bookmarks.getTree.mockResolvedValue(updated);
  bookmarks.get.mockResolvedValue([]);
  invalidateLibraryQuery();
  omnibox.onInputEntered.fire("design pattern", "currentTab");
  await vi.waitFor(() => expect(searchPanel).toHaveBeenCalledWith("design pattern", 42));
  expect(tabs.update).not.toHaveBeenCalled();
});

it("checks the native id and URL at acceptance even while a lookup is cached", async () => {
  const { bookmarks, tabs } = stubLibrary(true);
  await suggestOmnibox("react");
  bookmarks.get.mockResolvedValueOnce([{ ...decorator, id: "2" }]);
  await openOmniboxResult("react", "currentTab");
  expect(tabs.update).not.toHaveBeenCalled();
  expect(tabs.create).toHaveBeenCalledWith({ url: chrome.runtime.getURL(LIBRARY_PATH) });
});

it("respects a revoked consent while the previous default is still visible", async () => {
  const { omnibox, storage, tabs } = stubLibrary(true);
  const open = vi.fn(async () => true);
  registerOmnibox(open);
  const suggest = vi.fn();
  omnibox.onInputChanged.fire("react", suggest);
  await vi.waitFor(() => expect(suggest).toHaveBeenCalled());
  storage.local.get.mockImplementation(async (key) => ({ [key]: false }));
  omnibox.onInputEntered.fire("react", "currentTab");
  await vi.waitFor(() =>
    expect(tabs.create).toHaveBeenCalledWith({ url: chrome.runtime.getURL(LIBRARY_PATH) }),
  );
  expect(open).not.toHaveBeenCalled();
  expect(tabs.update).not.toHaveBeenCalled();
});

it.each([
  ["missinglocalpage", "missinglocalpage", "missinglocalpage"],
  ["design pattern", "? design pattern", "design pattern"],
  ["? decorator", "? decorator", "decorator"],
])(
  "opens the panel in Chrome's actual cancel-then-enter gesture for %s",
  async (input, accepted, expected) => {
    const { omnibox, tabs } = stubLibrary(true);
    const panel = vi.fn(async () => true);
    registerOmnibox(panel);
    const suggest = vi.fn();
    omnibox.onInputChanged.fire(input, suggest);
    await vi.waitFor(() => expect(suggest).toHaveBeenCalled());
    omnibox.onInputCancelled.fire();
    omnibox.onInputEntered.fire(accepted, "currentTab");
    // Waiting for a read before calling sidePanel.open loses Chrome's gesture.
    expect(panel).toHaveBeenCalledWith(expected, 42);
    expect(tabs.create).not.toHaveBeenCalled();
  },
);

it("does not keep a cancelled result for a new session or after the gesture expires", async () => {
  const { omnibox } = stubLibrary(true);
  const panel = vi.fn(async () => true);
  registerOmnibox(panel);
  for (const next of ["restart", "expire"]) {
    const suggest = vi.fn();
    omnibox.onInputChanged.fire("unmatched", suggest);
    await vi.waitFor(() => expect(suggest).toHaveBeenCalled());
    vi.useFakeTimers();
    try {
      omnibox.onInputCancelled.fire();
      if (next === "restart") omnibox.onInputStarted.fire();
      else vi.advanceTimersByTime(1200);
      omnibox.onInputEntered.fire("unmatched", "currentTab");
      expect(panel).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(0);
      panel.mockClear();
    } finally {
      vi.useRealTimers();
    }
  }
});

it.each(["review", "restart", "focus", "expired", "revoke", "different query"] as const)(
  "routes an explicit delayed review only in its original keyword session (%s)",
  async (action) => {
    const { omnibox, windows, tabs } = stubLibrary(true);
    const panel = vi.fn(async () => true);
    const clear = registerOmnibox(panel);
    const suggest = vi.fn();
    omnibox.onInputChanged.fire("design pattern", suggest);
    await vi.waitFor(() => expect(suggest).toHaveBeenCalled());
    vi.useFakeTimers();
    try {
      omnibox.onInputCancelled.fire();
      vi.advanceTimersByTime(action === "expired" ? 16000 : 3000);
      if (action === "restart") omnibox.onInputStarted.fire();
      if (action === "focus") windows.onFocusChanged.fire(13);
      if (action === "revoke") clear();
      if (action === "different query") omnibox.onInputChanged.fire("react", vi.fn());
      omnibox.onInputEntered.fire("? design pattern", "currentTab");
      // Panel activation must be synchronous. No async lookup can restore Chrome's gesture.
      if (action === "review") {
        expect(panel).toHaveBeenCalledWith("design pattern", 42);
        expect(tabs.create).not.toHaveBeenCalled();
      } else expect(panel).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(0);
      if (action !== "review") expect(panel).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  },
);
