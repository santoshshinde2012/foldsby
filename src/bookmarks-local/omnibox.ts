import { t } from "@/i18n";
import {
  isAddressQuery,
  isSafeBookmarkUrl,
  searchBookmarks,
  type ManagerBookmark,
} from "../lib/bookmarks/search";
import { hasConsent } from "./consent";
import { showLibrary } from "./library-tab";
import { queryLibrary } from "./library-query";
import { describeBookmarks, escapeXml } from "./omnibox-description";
import {
  reviewQuery,
  visitBookmark,
  type Destination,
  type Disposition,
  type PanelSearch,
} from "./omnibox-navigation";

const SUGGEST_LIMIT = 6;
const REVIEW_PREFIX = "? ";
const ACCEPT_GRACE_MS = 750;
const REVIEW_OWNER_MS = 15_000;

async function findMatches(
  text: string,
  current: () => boolean = () => true,
): Promise<ManagerBookmark[] | null> {
  const query = text.trim();
  if (!query) return [];
  if (!(await hasConsent()) || !current()) return null;
  const { bookmarks } = await queryLibrary();
  if (!current()) return null;
  // Chrome returns the destination when accepting a suggestion, but the
  // raw input for the default row. Never navigate to an arbitrary typed URL.
  if (isAddressQuery(query)) {
    if (!isSafeBookmarkUrl(query)) return [];
    const selected = bookmarks.find((bm) => bm.url === query);
    return selected ? [selected] : [];
  }
  const matches: ManagerBookmark[] = [];
  const seen = new Set<string>();
  for (const { bm } of searchBookmarks(bookmarks, query)) {
    if (seen.has(bm.url) || !isSafeBookmarkUrl(bm.url)) continue;
    matches.push(bm);
    seen.add(bm.url);
    if (matches.length === SUGGEST_LIMIT) break;
  }
  return matches;
}

export async function suggestOmnibox(
  text: string,
  current?: () => boolean,
): Promise<chrome.omnibox.SuggestResult[]> {
  return describeBookmarks((await findMatches(text, current)) ?? [], text);
}

interface Display {
  input: string;
  choices: Destination[];
  windowId: number | undefined;
}

export async function openOmniboxResult(
  text: string,
  disposition: Disposition = "newForegroundTab",
  shown?: Display,
  openSearch?: PanelSearch,
  reviewOwner = shown?.windowId,
) {
  const input = text.trim();
  if (!input) return showLibrary();
  const review = input.startsWith(REVIEW_PREFIX);
  const query = review ? input.slice(REVIEW_PREFIX.length).trim() : input;
  if (review) return reviewQuery(query, openSearch, reviewOwner);
  const original = shown?.input === input;
  const picked = shown?.choices.find((item) => item.url === input);
  if (shown && original && !shown.choices.length) {
    return reviewQuery(query, openSearch, shown.windowId);
  }
  // Use the actual displayed choice, even if rankings changed before Enter.
  // A fast Enter or a worker restart can also arrive before any row was shown.
  const match = original ? shown.choices[0] : (picked ?? (await findMatches(query))?.[0]);
  if (match && (await visitBookmark(match, disposition))) return;
  if (!openSearch || !(await hasConsent())) return showLibrary();
  const windowId = shown?.windowId ?? (await chrome.windows.getLastFocused()).id;
  return reviewQuery(picked ? shown!.input : query, openSearch, windowId);
}

async function setDefault(description: string): Promise<boolean> {
  try {
    await chrome.omnibox.setDefaultSuggestion({ description });
    return true;
  } catch {
    console.error("[BOOKMARKS_OMNIBOX_DEFAULT_FAILED]");
    return false;
  }
}

export function registerOmnibox(openSearch: PanelSearch): () => void {
  let revision = 0;
  let display: Display | undefined;
  // Chrome parses the XML asynchronously. Serialize writes so a slow title
  // cannot land after a newer result or after the user has left the bar.
  let pending: Promise<boolean> | undefined;
  function publish(description: string) {
    const request = revision;
    const write = () => request === revision && setDefault(description);
    pending = pending ? pending.then(write) : setDefault(description);
    return pending;
  }
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let ownerExpiry: ReturnType<typeof setTimeout> | undefined;
  let reviewOwner: number | undefined;
  function clearDisplay() {
    clearTimeout(expiry);
    clearTimeout(ownerExpiry);
    reviewOwner = undefined;
    display = undefined;
  }
  function reset() {
    revision++;
    clearDisplay();
    void publish(escapeXml(t("omnibox_hint")));
  }
  function cancel() {
    // Chrome also emits cancellation just before acceptance. Clear the visible
    // title now but keep the exact route for this gesture in memory. Reading
    // Chrome state again inside onInputEntered would lose panel activation.
    revision++;
    if (display) {
      // Moving down the dropdown can cancel the input long before Enter.
      // Chrome supplies the review text on acceptance. Retain only the
      // originating window number after discarding the private choices.
      clearTimeout(expiry);
      clearTimeout(ownerExpiry);
      reviewOwner = display.windowId;
      expiry = setTimeout(() => {
        display = undefined;
      }, ACCEPT_GRACE_MS);
      ownerExpiry = setTimeout(clearDisplay, REVIEW_OWNER_MS);
    }
    void publish(escapeXml(t("omnibox_hint")));
  }

  async function complete(
    request: number,
    text: string,
    suggest: (rows: chrome.omnibox.SuggestResult[]) => void,
  ) {
    const current = () => revision === request;
    const input = text.trim();
    clearDisplay();
    const review = input.startsWith(REVIEW_PREFIX);
    const [matches, owner] = await Promise.all([
      review ? hasConsent().then((allowed) => (allowed ? [] : null)) : findMatches(text, current),
      chrome.windows.getLastFocused(),
    ]);
    if (!current()) return;
    const rows = describeBookmarks(matches ?? [], text);
    const fallback = !input
      ? "omnibox_hint"
      : !matches
        ? "welcome_title"
        : review
          ? "omnibox_review"
          : "omnibox_empty";
    const promoted = await publish(rows[0]?.description ?? escapeXml(t(fallback)));
    if (!current()) return;
    if (matches && input) {
      display = { input, windowId: owner.id, choices: matches.map(({ id, url }) => ({ id, url })) };
    }
    const choices = promoted ? rows.slice(1) : rows;
    if (rows.length > 1) {
      // Keep the review action visible even where Chrome limits the dropdown.
      choices.splice(2, 0, {
        content: REVIEW_PREFIX + input,
        description: escapeXml(t("omnibox_review")),
      });
    }
    suggest(choices.slice(0, SUGGEST_LIMIT));
  }
  chrome.windows.onFocusChanged.addListener((windowId) => {
    const owner = display?.windowId ?? reviewOwner;
    if (owner !== undefined && owner !== windowId) reset();
  });
  chrome.omnibox.onInputStarted.addListener(reset);
  chrome.omnibox.onInputCancelled.addListener(cancel);
  chrome.omnibox.onInputChanged.addListener((text, suggest) => {
    const request = ++revision;
    void complete(request, text, suggest).catch(async () => {
      if (request !== revision) return;
      await publish(escapeXml(t("bookmarks_error_title")));
      if (request === revision) suggest([]);
    });
  });
  chrome.omnibox.onInputEntered.addListener((text, disposition) => {
    const shown = display;
    const owner = shown?.windowId ?? reviewOwner;
    reset();
    void openOmniboxResult(text, disposition, shown, openSearch, owner).catch(() =>
      console.error("[BOOKMARKS_OMNIBOX_FAILED]"),
    );
  });
  return reset;
}
export { escapeXml };
