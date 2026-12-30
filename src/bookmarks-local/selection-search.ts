import { t } from "../i18n";
import { QUERY_LIMITS } from "../lib/bookmarks/search-limits";
import { hasConsent } from "./consent";
import { LIBRARY_PATH } from "./library-tab";
import { isWindowId, SELECTION_READY, TAKE_SELECTION } from "./selection-channel";

const MENU = "foldsby-search-selection";
const DELIVERY_MS = 15_000;

function updateMenu(): Promise<void> {
  // Use callbacks for Chrome 116–122. Foldsby owns a single context menu.
  return new Promise<void>((resolve, reject) => {
    chrome.contextMenus.removeAll(() => {
      if (chrome.runtime.lastError) return reject(new Error("remove menu"));
      void hasConsent()
        .then((allowed) => {
          if (!allowed) return resolve();
          chrome.contextMenus.create(
            {
              id: MENU,
              title: t("selection_search"),
              contexts: ["selection"],
            },
            () => {
              if (chrome.runtime.lastError) reject(new Error("create menu"));
              else resolve();
            },
          );
        })
        .catch(reject);
    });
  });
}

// Keep the input's UTF-16 limit, without splitting a grapheme or processing
// the tail of a large selection. Never let bidi overrides reorder the query.
function normalizeQuery(value: string): string {
  const max = QUERY_LIMITS.MAX_QUERY_CHARS;
  let text = "";
  for (const char of value) {
    if (/[\s\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(char)) {
      if (!text || text.endsWith(" ")) continue;
      text += " ";
    } else text += char;
    if (text.length > max) {
      const boundary = new Intl.Segmenter().segment(text).containing(max);
      return text.slice(0, boundary?.index ?? max).trimEnd();
    }
  }
  return text.trimEnd();
}

interface Delivery {
  text: string;
  expires: number;
  ready: boolean;
  timer: ReturnType<typeof setTimeout>;
}

export function registerSelectionSearch() {
  const pending = new Map<number, Delivery>();
  let updating = Promise.resolve();
  function forget(windowId: number) {
    const entry = pending.get(windowId);
    if (!entry) return;
    clearTimeout(entry.timer);
    entry.text = "";
    pending.delete(windowId);
  }
  function refresh() {
    for (const id of pending.keys()) forget(id);
    updating = updating.then(updateMenu).catch(() => console.error("[SELECTION_MENU_FAILED]"));
  }

  async function openSearch(query: string, windowId: number): Promise<boolean> {
    if (!isWindowId(windowId)) return false;
    const text = normalizeQuery(query);
    if (!text) return false;
    forget(windowId);
    const delivery: Delivery = {
      text,
      expires: Date.now() + DELIVERY_MS,
      ready: false,
      timer: setTimeout(() => forget(windowId), DELIVERY_MS),
    };
    pending.set(windowId, delivery);
    try {
      // Native controls require open() in the original user gesture.
      const [, allowed] = await Promise.all([chrome.sidePanel.open({ windowId }), hasConsent()]);
      if (pending.get(windowId) !== delivery) return true;
      if (!allowed) {
        forget(windowId);
        return false;
      }
      delivery.ready = true;
      // A newly opened panel will also ask on mount if it missed the signal.
      void chrome.runtime.sendMessage(SELECTION_READY).catch(() => undefined);
      return true;
    } catch {
      // Do not let an older action trigger a fallback over newer results.
      if (pending.get(windowId) !== delivery) return true;
      forget(windowId);
      console.error("[SELECTION_PANEL_FAILED]");
      return false;
    }
  }

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === MENU && tab && info.selectionText)
      void openSearch(info.selectionText, tab.windowId);
  });

  async function take(
    sender: chrome.runtime.MessageSender,
    windowId: number,
  ): Promise<string | null> {
    const entry = pending.get(windowId);
    if (
      !entry?.ready ||
      sender.id !== chrome.runtime.id ||
      sender.tab ||
      (sender.frameId !== undefined && sender.frameId !== 0) ||
      sender.origin !== "chrome-extension://" + chrome.runtime.id ||
      sender.url !== chrome.runtime.getURL(LIBRARY_PATH)
    )
      return null;
    // A panel sender can lack documentId, unlike a regular library tab.
    // Verify the exact extension document and its view type either way.
    const panels = await chrome.runtime.getContexts({
      ...(sender.documentId ? { documentIds: [sender.documentId] } : {}),
      documentUrls: [sender.url],
      contextTypes: [chrome.runtime.ContextType.SIDE_PANEL],
    });
    // Chromium reports WINDOW_ID_NONE (-1) for some side panel contexts.
    // In that case use the window resolved by the verified panel at mount.
    if (
      !panels.some(
        (panel) => panel.windowId === chrome.windows.WINDOW_ID_NONE || panel.windowId === windowId,
      )
    )
      return null;
    const allowed = await hasConsent();
    if (pending.get(windowId) !== entry) return null;
    const result = allowed && Date.now() < entry.expires ? entry.text : null;
    forget(windowId);
    return result;
  }
  chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
    if (
      !message ||
      typeof message !== "object" ||
      !("type" in message) ||
      message.type !== TAKE_SELECTION ||
      !("windowId" in message) ||
      !isWindowId(message.windowId)
    )
      return false;
    void take(sender, message.windowId)
      .then(respond)
      .catch(() => {
        console.error("[SELECTION_DELIVERY_FAILED]");
        respond(null);
      });
    return true;
  });
  return { refresh, openSearch };
}
