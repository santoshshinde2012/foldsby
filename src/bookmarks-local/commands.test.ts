import { afterEach, expect, it, vi } from "vitest";
import { openSidePanel } from "./commands";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("opens the side panel with the command tab window id", async () => {
  const open = vi.fn(async () => undefined);
  const getLastFocused = vi.fn(async () => ({ id: 3 }));
  vi.stubGlobal("chrome", {
    sidePanel: { open },
    windows: { getLastFocused },
  });
  await openSidePanel({ windowId: 9 } as chrome.tabs.Tab);
  expect(open).toHaveBeenCalledWith({ windowId: 9 });
  expect(getLastFocused).not.toHaveBeenCalled();
});
