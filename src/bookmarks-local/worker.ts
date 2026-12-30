import { CONSENT_KEY, hasConsent } from "./consent";
import { getFilingRulesForRecovery } from "../lib/bookmarks/db";
import { learnChoice } from "./suggestions/learning";
import { correction, fromCreation, propose } from "./suggestions/observe";
import {
  ENABLED_KEY,
  SAVE_KEY,
  POPUPS_KEY,
  popupsEnabled,
  recentSave,
  rememberSave,
  suggestionsEnabled,
  withSaveLock,
} from "./suggestions/session";
import { showLibrary, updateToolbar } from "./suggestions/toolbar";
import { closePageReview, connectPageReview, showPageReview } from "./suggestions/page-review";
import { captureSavedPageMetadata } from "./capture-metadata";
import { registerOmnibox } from "./omnibox";
import { registerSelectionSearch } from "./selection-search";
import { registerCommands } from "./commands";
import { libraryChanged, loadLibrary } from "./library-data";
import { invalidateLibraryQuery } from "./library-query";

// Chrome owns Ctrl+D. Observe native saves and register listeners synchronously
// on every MV3 wake. A page card never opens an extension popup on its own.
const open = () => {
  void showLibrary().catch((error: unknown) => console.error("[BOOKMARKS_OPEN_FAILED]", error));
};
chrome.action.onClicked.addListener(open);
chrome.runtime.onConnect.addListener(connectPageReview);
const { refresh: refreshSelectionMenu, openSearch } = registerSelectionSearch();
const clearOmnibox = registerOmnibox(openSearch);
registerCommands();
void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);
chrome.runtime.onStartup.addListener(() => {
  refreshSelectionMenu();
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);
});
// The first-run page is also the normal library entry point. Closing it
// leaves Foldsby dormant until the user opens it again from the toolbar.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  refreshSelectionMenu();
  if (reason === "install") open();
  if (reason === "update") handleWelcome();
});

function handleWelcome() {
  void hasConsent()
    .then((allowed) => {
      if (!allowed) open();
    })
    .catch((error: unknown) => console.error("[CONSENT_READ_FAILED]", error));
}

function handle(operation: () => Promise<void>) {
  void withSaveLock(async () => {
    if (await hasConsent()) await operation();
  }).catch((error: unknown) => console.error("[BOOKMARKS_SUGGEST_FAILED]", error));
}

let importing = false;
let revision = 0;
chrome.bookmarks.onImportBegan.addListener(() => {
  importing = true;
  invalidateLibraryQuery();
  createdBurst.length = 0;
  revision++;
});
chrome.bookmarks.onImportEnded.addListener(() => {
  importing = false;
  invalidateLibraryQuery();
});

const SYNC_BURST_MS = 1000;
const SYNC_BURST_COUNT = 8;
const createdBurst: number[] = [];

// A syncing node belongs to account storage. A single save there is still a
// normal save. Only suppress imports and actual bursts of creation events.
function recordCreation(node: chrome.bookmarks.BookmarkTreeNode) {
  if (!node.url) return "single";
  const now = Date.now();
  while (createdBurst.length && now - createdBurst[0]! > SYNC_BURST_MS) createdBurst.shift();
  // Keep at most one window of events. Clear the previous card once,
  // rather than queuing one storage operation per bookmark in a large sync.
  const continuing = createdBurst.length === SYNC_BURST_COUNT;
  if (continuing) createdBurst.shift();
  createdBurst.push(now);
  if (continuing) return "continuing";
  return createdBurst.length === SYNC_BURST_COUNT ? "start" : "single";
}

chrome.bookmarks.onCreated.addListener((_id, node) => {
  if (importing) return;
  invalidateLibraryQuery();
  const burst = recordCreation(node);
  if (burst === "continuing") return;
  const when = Date.now();
  if (burst === "start") {
    revision++;
    handle(async () => {
      await rememberSave(null);
    });
    return;
  }
  const request = ++revision;
  handle(async () => {
    if (request !== revision) return;
    const saved = fromCreation(node, when);
    if (!saved) return;
    await captureSavedPageMetadata(saved.id, saved.url);
    if (request !== revision || !(await suggestionsEnabled())) return;
    const [tree, rules] = await Promise.all([loadLibrary(), getFilingRulesForRecovery()]);
    if (request === revision) await rememberSave(propose(saved, tree, rules));
  });
});

chrome.bookmarks.onMoved.addListener((id, info) => {
  invalidateLibraryQuery();
  if (info.oldParentId === info.parentId) return;
  const when = Date.now();
  handle(async () => {
    const saved = await recentSave();
    if (!saved) return;
    if (id !== saved.id) {
      if (saved.ancestors.includes(id)) await rememberSave(null);
      return;
    }
    // Consume once. A later Undo or move of this bookmark is not a second
    // answer to the initial suggestion.
    await rememberSave(null);
    if (info.oldParentId !== saved.parentId || !(await suggestionsEnabled())) return;
    const choice = correction(saved, await loadLibrary(), info.parentId, when);
    if (choice) await learnChoice(choice.bookmark, choice.folder, when);
  });
});
chrome.bookmarks.onChanged.addListener((id) => {
  invalidateLibraryQuery();
  handle(async () => {
    const saved = await recentSave();
    if (!saved) return;
    if (id === saved.id && (await suggestionsEnabled())) {
      await rememberSave(propose(saved, await loadLibrary(), await getFilingRulesForRecovery()));
    } else if (saved.ancestors.includes(id)) {
      await rememberSave(null);
    }
  });
});
chrome.bookmarks.onRemoved.addListener((id) => {
  invalidateLibraryQuery();
  handle(async () => {
    const saved = await recentSave();
    if (saved && (id === saved.id || saved.ancestors.includes(id))) await rememberSave(null);
  });
});

// Let immediate edits settle. The toolbar and library remain usable even
// when site access is withheld or the user leaves the page during this wait.
const CARD_DELAY_MS = 600;
let cardTimer: ReturnType<typeof setTimeout> | undefined;
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes[CONSENT_KEY]) refreshSelectionMenu();
  if (changes[CONSENT_KEY] || libraryChanged(changes)) invalidateLibraryQuery();
  if (changes[CONSENT_KEY] && changes[CONSENT_KEY].newValue !== true) {
    clearOmnibox();
    revision++;
    clearTimeout(cardTimer);
    closePageReview();
    // This cleanup must run even when processing new saves is forbidden.
    void withSaveLock(async () => {
      await rememberSave(null);
      await updateToolbar(null);
    }).catch((error: unknown) => console.error("[CONSENT_RESET_FAILED]", error));
    return;
  }
  if (changes[ENABLED_KEY] || changes[POPUPS_KEY])
    handle(async () => {
      const enabled = await suggestionsEnabled();
      if (!enabled || !(await popupsEnabled())) {
        clearTimeout(cardTimer);
        closePageReview();
        if (!enabled) await rememberSave(null);
      }
    });
});
chrome.permissions.onRemoved.addListener(() => {
  clearTimeout(cardTimer);
  closePageReview();
});
chrome.storage.session.onChanged.addListener((changes) => {
  if (!changes[SAVE_KEY]) return;
  handle(async () => {
    const latest = await recentSave();
    clearTimeout(cardTimer);
    closePageReview(!latest);
    if (latest?.proposal) cardTimer = setTimeout(() => handle(showPageReview), CARD_DELAY_MS);
    await updateToolbar(latest);
  });
});
