import { useEffect, useState } from "react";
import { isWindowId, SELECTION_READY, TAKE_SELECTION } from "./selection-channel";

export function useSelectionSearch(onSearch: (text: string) => void) {
  const [isPanel, setPanel] = useState(false);
  useEffect(() => listenForSelection(onSearch, () => setPanel(true)), [onSearch]);
  return isPanel;
}

export function listenForSelection(
  onSearch: (text: string) => void,
  onPanel?: () => void,
): () => void {
  let active = true;
  let unsubscribe: (() => void) | undefined;
  function failed() {
    if (active) console.error("[SELECTION_SEARCH_FAILED]");
  }
  async function subscribe() {
    // Bind a real panel to its window once. The regular library tab shares
    // this entry point but should never pull or observe panel requests.
    const [tab, owner] = await Promise.all([chrome.tabs.getCurrent(), chrome.windows.getCurrent()]);
    const windowId = owner.id;
    if (!active || tab || !isWindowId(windowId)) return;

    onPanel?.();
    let collecting = false;
    let again = false;
    async function collect() {
      if (!active) return;
      if (collecting) {
        again = true;
        return;
      }
      collecting = true;
      // The mount check and one or more readiness signals can coincide.
      // Serialize pulls and keep the last nonempty response in the batch.
      let latest: string | undefined;
      do {
        again = false;
        try {
          const text: unknown = await chrome.runtime.sendMessage({
            type: TAKE_SELECTION,
            windowId,
          });
          if (typeof text === "string" && text) latest = text;
        } catch {
          failed();
        }
      } while (active && again);
      collecting = false;
      if (active && latest) onSearch(latest);
    }
    const receive = (message: unknown) => {
      if (message === SELECTION_READY) void collect();
    };
    chrome.runtime.onMessage.addListener(receive);
    unsubscribe = () => chrome.runtime.onMessage.removeListener(receive);
    await collect();
  }
  void subscribe().catch(failed);
  return () => {
    active = false;
    unsubscribe?.();
  };
}
