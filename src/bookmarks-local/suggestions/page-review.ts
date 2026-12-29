import { t, uiDirection, uiLanguage } from "../../i18n";
import { getManagerData, type ManagerFolder } from "../../lib/bookmarks/manager";
import type { TidyUndo } from "../../lib/bookmarks/tidy";
import latin from "../../ui/fonts/geist-latin.woff2?inline";
import extended from "../../ui/fonts/geist-latin-ext.woff2?inline";
import { ICON_SHAPES, ICON_STROKE } from "../../ui/icons";
import {
  MARK_TILE_VIEWBOX,
  MARK_BACK,
  MARK_BACK_COLOR,
  MARK_FRONT,
  MARK_FRONT_COLOR,
  MARK_SLIT,
  MARK_SLIT_COLOR,
} from "../../ui/mark";
import { canReplaceUndo, keepMove, readPendingMove, undoMove } from "../moves";
import { decide } from "./decide";
import { eligibleSaveUrl } from "./eligibility";
import { mountPageCard } from "./page-card";
import { CardAction, type PageCardOptions } from "./page-contract";
import { pageStyles } from "./page-styles";
import { reason, reviewedFolders } from "./presentation";
import { matchSave, popupsEnabled, recentSave, suggestionsEnabled, type Review } from "./session";
import { hasSiteAccess } from "../../lib/bookmarks/site-access";

// The live port owns one short-lived view. Keep privileged browser objects,
// the exact destinations the user saw and the recovery journal in the worker.
interface PageReview {
  token: string;
  tabId: number;
  review: Review;
  folders: ManagerFolder[];
  port?: chrome.runtime.Port;
  documentId?: string;
  previous: TidyUndo | null;
  undo?: TidyUndo;
  busy: boolean;
}
let active: PageReview | undefined;

function cardOptions({ token, review, folders, previous }: PageReview): PageCardOptions {
  return {
    token,
    url: review.bookmark.url,
    css: pageStyles(),
    // Binary input for FontFace. No extension URL is exposed to the page.
    fonts: [extended, latin].map((font) => font.slice(font.indexOf(",") + 1)),
    dir: uiDirection(),
    lang: uiLanguage(),
    brand: t("bookmarks_local_brand"),
    heading: t("bookmarks_save_heading"),
    title: review.bookmark.title || review.bookmark.host,
    current: t("bookmarks_save_status", { folder: review.source.path }),
    proposedId: review.destination.id,
    reason: reason(review.proposal),
    folders: folders.map(({ id, path }) => ({ id, path })),
    icons: {
      viewBox: MARK_TILE_VIEWBOX,
      capsules: [
        { ...MARK_BACK, fill: MARK_BACK_COLOR },
        { ...MARK_FRONT, fill: MARK_FRONT_COLOR },
        { ...MARK_SLIT, fill: MARK_SLIT_COLOR },
      ],
      close: ICON_SHAPES.x.map(({ p }) => p),
      stroke: String(ICON_STROKE.width),
    },
    labels: {
      replace: previous ? t("bookmarks_save_replace_undo") : "",
      move: t("bookmarks_save_accept"),
      alternate: t("bookmarks_save_alternate"),
      confirm: t("bookmarks_move"),
      keep: t("bookmarks_save_keep"),
      dismiss: t("bookmarks_save_skip"),
      undo: t("bookmarks_toast_undo"),
      finish: t("bookmarks_local_keep"),
      failed: t("bookmarks_save_apply_failed"),
    },
  };
}

async function matchingTab(url: string): Promise<number | undefined> {
  if (
    !eligibleSaveUrl(url) ||
    !(await popupsEnabled()) ||
    !(await suggestionsEnabled()) ||
    !(await hasSiteAccess())
  )
    return;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  // Chrome omits the URL when site access is withheld. Never request the
  // tabs permission, switch tabs, or use the most recent URL as a substitute.
  if (
    !tab ||
    tab.incognito ||
    tab.url !== url ||
    tab.pendingUrl ||
    /^https?:\/\/(?:chromewebstore\.google\.com|chrome\.google\.com\/webstore)(?:\/|$)/i.test(url)
  )
    return;
  return tab.id;
}

export function closePageReview(preserveMove = false): void {
  if (preserveMove && (active?.busy || active?.undo)) return;
  const previous = active;
  active = undefined;
  previous?.port?.disconnect();
}

export async function showPageReview(): Promise<void> {
  const saved = await recentSave();
  if (!saved?.proposal) return;
  const tabId = await matchingTab(saved.url);
  if (tabId === undefined) return;
  const [data, previous] = await Promise.all([getManagerData(), readPendingMove()]);
  if (previous && !canReplaceUndo(previous, data, saved.id)) return;
  const review = matchSave(data, saved);
  if (!review) return;
  const folders = reviewedFolders(data, review.source);
  if (!folders.some((folder) => folder.id === review.destination.id)) return;
  closePageReview();
  const card: PageReview = {
    tabId,
    review,
    folders,
    previous,
    busy: false,
    token: crypto.randomUUID(),
  };
  active = card;
  try {
    // Chrome serializes the self-contained view. There is no always-running
    // content script, page-world bridge, externally accessible URL or iframe.
    const [result] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      world: "ISOLATED",
      func: mountPageCard,
      args: [cardOptions(card)],
    });
    if (active !== card) return;
    if (!result?.result || !result.documentId) return closePageReview();
    card.documentId = result.documentId;
    if (card.port && card.port.sender?.documentId !== card.documentId) closePageReview();
  } catch {
    if (active === card) closePageReview();
    // The tab can navigate or Chrome can deny injection on a protected page.
    // The revision stays available in the library without logging a URL.
    console.warn("[BOOKMARKS_CARD_UNAVAILABLE]");
  }
}

// Register synchronously at the worker composition root. A different page,
// child frame, extension view or obsolete injected script cannot take action.
export function connectPageReview(port: chrome.runtime.Port): void {
  const card = active;
  const sender = port.sender;
  if (
    !card ||
    card.port ||
    port.name !== card.token ||
    sender?.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    sender.tab?.id !== card.tabId ||
    sender.url !== card.review.bookmark.url ||
    !sender.documentId ||
    (card.documentId && sender.documentId !== card.documentId)
  ) {
    port.disconnect();
    return;
  }
  card.port = port;
  port.onDisconnect.addListener(() => {
    if (active === card) active = undefined;
  });
  port.onMessage.addListener((message: unknown) => {
    if (active !== card || card.busy || card.documentId !== sender.documentId) return;
    const action = CardAction.safeParse(message);
    if (!action.success) return closePageReview();
    card.busy = true;
    void applyAction(card, action.data)
      .catch(() => {
        if (active !== card) return;
        port.postMessage({ kind: "error", message: t("bookmarks_save_apply_failed") });
      })
      .finally(() => {
        card.busy = false;
      });
  });
}

async function applyAction(card: PageReview, action: CardAction): Promise<void> {
  const { review, folders } = card;
  const tabId = await matchingTab(review.bookmark.url);
  if (active !== card) return;
  if (tabId !== card.tabId) return closePageReview();
  if (action.kind === "undo" || action.kind === "finish") {
    if (!card.undo) return closePageReview();
    await (action.kind === "undo" ? undoMove(card.undo) : keepMove(card.undo));
  } else if (card.undo) {
    return closePageReview();
  } else if (action.kind === "move" || action.kind === "replace") {
    if ((action.kind === "replace") !== !!card.previous) return closePageReview();
    const target = folders.find((folder) => folder.id === action.id);
    if (!target) return closePageReview();
    const undo = await decide(review, target, card.previous ?? undefined);
    if (active !== card || !undo) return;
    card.undo = undo;
    card.port?.postMessage({
      kind: "done",
      message: t("bookmarks_save_moved", { folder: target.name }),
    });
    return;
  } else {
    await decide(review, action.kind);
  }
  if (active === card) closePageReview();
}
