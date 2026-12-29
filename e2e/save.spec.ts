import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { readStoredRules as rules } from "./stored-rules";

test.use({ grantSiteAccess: true });

async function openPreferences(library: Page) {
  await library.getByRole("button", { name: "Settings", exact: true }).click();
  await library.getByRole("button", { name: "Preferences", exact: true }).click();
  await expect(library.getByRole("switch", { name: "Suggest folders on save" })).toBeEnabled();
}

async function prepare(library: Page) {
  expect(
    await library.evaluate(() =>
      chrome.permissions.contains({ origins: ["http://*/*", "https://*/*"] }),
    ),
  ).toBe(true);
  return library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (node) => node.folderType === "other",
    )!;
    const folder = (title: string) => chrome.bookmarks.create({ parentId: root.id, title });
    const research = await folder("Research");
    const inbox = await folder("Inbox");
    const later = await folder("Read later");
    for (const slug of ["one", "two"]) {
      await chrome.bookmarks.create({
        parentId: research.id,
        url: "https://studio.test/" + slug,
        title: "Studio " + slug,
      });
    }
    return { research: research.id, inbox: inbox.id, later: later.id };
  });
}

const create = (page: Page, parentId: string, slug: string) =>
  page.evaluate(
    async ({ parentId, slug }) =>
      (
        await chrome.bookmarks.create({
          parentId,
          title: "Designing a type scale",
          url: "https://studio.test/" + slug,
        })
      ).id,
    { parentId, slug },
  );
const badge = (page: Page) => page.evaluate(() => chrome.action.getBadgeText({}));
const parent = (page: Page, id: string) =>
  page.evaluate(async (id) => (await chrome.bookmarks.get(id))[0]?.parentId, id);
const card = (page: Page) => page.getByRole("region", { name: "Suggested folder" });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const host = "[data-foldsby-bookmarks]";

// The page cannot see the card's closed shadow DOM. Inspect it from the
// extension's isolated world, then use Chromium input for every actual choice.
function inspectCard(library: Page, selector: string, tryUntrustedClick = false) {
  return library.evaluate(
    async ({ host, selector, tryUntrustedClick }) => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id === undefined) throw new Error("Missing active tab");
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [0] },
        args: [host, selector, tryUntrustedClick],
        func: (host: string, selector: string, tryUntrustedClick: boolean) => {
          const element = document.querySelector<HTMLElement>(host);
          const root = element && chrome.dom.openOrClosedShadowRoot(element);
          const control = root?.querySelector<HTMLElement>(selector);
          if (!control) return null;
          const { x, y, width, height } = control.getBoundingClientRect();
          if (!width || !height) return null;
          if (tryUntrustedClick) {
            control.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
          }
          return {
            x: x + width / 2,
            y: y + height / 2,
            text:
              control.getAttribute("aria-label") ??
              (control.innerText ?? control.textContent ?? "").trim(),
            font: getComputedStyle(control).fontFamily,
            disabled: control.matches(":disabled"),
            focused: root?.activeElement === control,
            options:
              control instanceof HTMLSelectElement
                ? Array.from(control.options, (option) => option.text)
                : [],
          };
        },
      });
      return frame?.result;
    },
    { host, selector, tryUntrustedClick },
  );
}

async function clickCard(library: Page, site: Page, selector: string, label: string) {
  const control = await inspectCard(library, selector);
  expect(control).toMatchObject({ text: label, disabled: false });
  await site.mouse.click(control!.x, control!.y);
}

async function expectSuggestion(library: Page, site: Page) {
  await expect(site.locator(host)).toHaveCount(1);
  await expect
    .poll(() => inspectCard(library, ".path"))
    .toMatchObject({
      text: expect.stringContaining("Research"),
    });
  // The initial 400 ms guard ignores clicks aimed at the page underneath.
  await site.waitForTimeout(500);
}

async function expectToolbarOnly(library: Page, site: Page) {
  await expect.poll(() => badge(library)).toBe("1");
  await expect(card(library)).toContainText("Other bookmarks / Research");
  // Watch beyond the worker's coalescing delay. An immediate count can pass
  // even when the card is about to appear.
  await expect(site.locator(host).waitFor({ state: "attached", timeout: 1_500 })).rejects.toThrow(
    /Timeout/,
  );
}

test("a native save preserves focus and only a trusted click can move the bookmark, with Undo", async ({
  library,
  site,
  context,
}) => {
  const { inbox, research } = await prepare(library);
  await site.bringToFront();
  await site.evaluate(() => {
    const child = document.createElement("iframe");
    child.srcdoc = "<p>Embedded content</p>";
    document.body.append(child);
  });
  const draft = site.getByRole("textbox", { name: "Draft" });
  await draft.fill("Still writing");
  await draft.evaluate((input) => {
    input.addEventListener("blur", () => input.setAttribute("data-blurred", "yes"), { once: true });
  });
  const opened: string[] = [];
  context.on("page", (page) => opened.push(page.url()));
  const id = await create(library, inbox, "saved");
  await expectSuggestion(library, site);
  expect(opened).toEqual([]);
  expect(await inspectCard(library, ".brand")).toMatchObject({
    text: "Foldsby",
    font: /^FoldsbyGeist-/,
  });
  const cardFonts = () =>
    site.evaluate(
      () =>
        Array.from(document.fonts).filter(
          (face) => face.family.startsWith("FoldsbyGeist-") && face.status === "loaded",
        ).length,
    );
  await expect.poll(cardFonts).toBe(2);
  expect(await draft.evaluate((input) => getComputedStyle(input).fontFamily)).not.toContain(
    "FoldsbyGeist-",
  );
  expect(await inspectCard(library, "svg.mark rect")).not.toBeNull();
  await expect(site.frameLocator("iframe").locator(host)).toHaveCount(0);
  expect(await site.locator(host).evaluate((node) => node.shadowRoot === null)).toBe(true);
  await expect(draft).toBeFocused();
  await expect(draft).not.toHaveAttribute("data-blurred", "yes");
  await site.keyboard.type(" here");
  await expect(draft).toHaveValue("Still writing here");

  expect(await inspectCard(library, "button.primary", true)).toMatchObject({
    text: "Move here",
    disabled: false,
  });
  expect(await parent(library, id)).toBe(inbox);
  expect(await rules(library)).toEqual([]);
  await clickCard(library, site, "button.primary", "Move here");
  await expect.poll(() => parent(library, id)).toBe(research);
  await expect.poll(() => badge(library)).toBe("");
  await expect.poll(() => inspectCard(library, "button.undo")).toMatchObject({ text: "Undo" });
  // The success view re-arms the same guard when it replaces the actions.
  await site.waitForTimeout(500);
  await clickCard(library, site, "button.undo", "Undo");
  await expect.poll(() => parent(library, id)).toBe(inbox);
  await expect.poll(() => rules(library)).toEqual([]);
  await expect(site.locator(host)).toHaveCount(0);
  await expect.poll(cardFonts).toBe(0);
});

test("the in-page folder chooser moves a save to a different folder and learns that choice", async ({
  library,
  site,
}) => {
  const { inbox, later } = await prepare(library);
  await site.bringToFront();
  const id = await create(library, inbox, "saved");
  await expectSuggestion(library, site);
  await clickCard(library, site, "button.choose", "Choose another folder");
  const select = await inspectCard(library, "select.folders");
  expect(select).toMatchObject({ focused: true });
  const index = select!.options.findIndex((option) => option.endsWith("Read later"));
  expect(index).toBeGreaterThanOrEqual(0);
  await site.keyboard.press("Home");
  for (let i = 0; i < index; i++) await site.keyboard.press("ArrowDown");
  expect(await inspectCard(library, ".selection")).toMatchObject({ text: select!.options[index] });
  expect(await parent(library, id)).toBe(inbox);
  await clickCard(library, site, "button.primary", "Move to folder");
  await expect.poll(() => parent(library, id)).toBe(later);
  await expect
    .poll(() => rules(library))
    .toContainEqual(expect.objectContaining({ folderName: "Read later", taught: true }));
  await expect.poll(() => badge(library)).toBe("");
});

test("dismissing the in-page card clears the review without filing or learning", async ({
  library,
  site,
}) => {
  const { inbox } = await prepare(library);
  await site.bringToFront();
  const id = await create(library, inbox, "saved");
  await expectSuggestion(library, site);
  await clickCard(library, site, "button.close", "Dismiss suggestion");
  await expect(site.locator(host)).toHaveCount(0);
  await expect.poll(() => badge(library)).toBe("");
  await expect(card(library)).toHaveCount(0);
  expect(await parent(library, id)).toBe(inbox);
  expect(await rules(library)).toEqual([]);
});

test("a different active URL gets no card and a native correction clears the matching card", async ({
  library,
  site,
}) => {
  const { inbox, later } = await prepare(library);
  await site.bringToFront();
  const other = await create(library, inbox, "other");
  await expectToolbarOnly(library, site);
  const id = await create(library, inbox, "saved");
  await expectSuggestion(library, site);
  await library.evaluate(({ id, parentId }) => chrome.bookmarks.move(id, { parentId }), {
    id,
    parentId: later,
  });
  await expect(site.locator(host)).toHaveCount(0);
  await expect.poll(() => badge(library)).toBe("");
  expect(await parent(library, other)).toBe(inbox);
});

test("muting in-page suggestions clears the card and preserves toolbar review across reloads", async ({
  library,
  site,
}) => {
  const { inbox } = await prepare(library);
  await openPreferences(library);
  const toggle = library.getByRole("switch", { name: "Show in-page suggestions" });
  await expect(toggle).toBeChecked();
  await site.bringToFront();
  const first = await create(library, inbox, "saved");
  await expectSuggestion(library, site);
  await toggle.uncheck();
  await expect(site.locator(host)).toHaveCount(0);
  expect(await badge(library)).toBe("1");
  await library.reload();
  await openPreferences(library);
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  await expect(library.getByRole("switch", { name: "Suggest folders on save" })).toBeChecked();
  await library.evaluate((id) => chrome.bookmarks.remove(id), first);
  await expect.poll(() => badge(library)).toBe("");
  await site.bringToFront();
  const id = await create(library, inbox, "saved");
  await expectToolbarOnly(library, site);
  expect(await parent(library, id)).toBe(inbox);
  expect(await rules(library)).toEqual([]);
});

test("a new Chrome save gets a toolbar suggestion from existing pages and one reversible move", async ({
  library,
  context,
}) => {
  const { inbox, research } = await prepare(library);
  const id = await create(library, inbox, "new");
  await expect.poll(() => badge(library)).toBe("1");
  await expect(card(library)).toContainText("Other bookmarks / Research");
  await expect(card(library)).toContainText("You saved other pages from studio.test here.");
  expect(await parent(library, id)).toBe(inbox);
  expect(await rules(library)).toEqual([]);
  const url = await library.evaluate(() => chrome.action.getPopup({}));
  expect(url).toBe(library.url() + "?review");
  // A Chrome action popup is an extension view rather than a Playwright tab.
  // Verify its actual rendered size before exercising the same packaged URL.
  await library.evaluate(() => chrome.action.openPopup());
  await expect
    .poll(() =>
      library.evaluate(() => {
        const view = chrome.extension.getViews({ type: "popup" })[0];
        const doc = view?.document;
        return (
          !!view &&
          !!doc?.body?.innerText.includes("Move here") &&
          doc.documentElement.scrollWidth <= view.innerWidth
        );
      }),
    )
    .toBe(true);
  await library.evaluate(() => chrome.extension.getViews({ type: "popup" })[0]?.close());
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 384, height: 600 });
  await popup.goto(url);
  await expect(card(popup)).toContainText("Designing a type scale");
  await expect(popup.getByRole("searchbox")).toHaveCount(0);
  expect(
    await popup.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
  await button(popup, "Move here").click();
  await expect(button(popup, "Keep move")).toBeVisible();
  expect(await parent(library, id)).toBe(research);
  await expect.poll(() => badge(library)).toBe("");
  expect(await rules(library)).toContainEqual(
    expect.objectContaining({ folderName: "Research", taught: true }),
  );
  await button(popup, "Undo").click();
  await expect.poll(() => parent(library, id)).toBe(inbox);
  await expect.poll(() => rules(library)).toEqual([]);
  await expect(card(library)).toHaveCount(0);
});

test("a native folder correction overrides the next suggestion, dismissing is neutral and opt-out stops learning", async ({
  library,
}) => {
  const { inbox, later } = await prepare(library);
  const id = await create(library, inbox, "new");
  await expect(card(library)).toBeVisible();
  await library.evaluate(({ id, parentId }) => chrome.bookmarks.move(id, { parentId }), {
    id,
    parentId: later,
  });
  await expect
    .poll(() => rules(library))
    .toContainEqual(expect.objectContaining({ folderName: "Read later", taught: true }));
  await expect.poll(() => badge(library)).toBe("");
  const learned = await rules(library);
  const next = await create(library, inbox, "next");
  await expect(card(library)).toContainText("Other bookmarks / Read later");
  await expect(card(library)).toContainText("Based on your previous choices.");
  await button(library, "Dismiss suggestion").click();
  await expect(card(library)).toHaveCount(0);
  expect(await parent(library, next)).toBe(inbox);
  expect(await rules(library)).toEqual(learned);
  await openPreferences(library);
  const active = library.getByRole("switch", { name: "Suggest folders on save" });
  await expect(active).toBeChecked();
  await active.uncheck();
  await expect(active).toBeEnabled();
  await library.reload();
  await openPreferences(library);
  await expect(library.getByRole("switch", { name: "Suggest folders on save" })).not.toBeChecked();
  await library.keyboard.press("Escape");
  const off = await create(library, inbox, "disabled");
  await library.evaluate(({ id, parentId }) => chrome.bookmarks.move(id, { parentId }), {
    id: off,
    parentId: later,
  });
  await expect(library.getByRole("article", { name: "Designing a type scale" })).toHaveCount(3);
  expect(await rules(library)).toEqual(learned);
  expect(await badge(library)).toBe("");
});

test("alternate folder and Keep here learn without moving a stale bookmark", async ({
  library,
}) => {
  const { inbox, later } = await prepare(library);
  const id = await create(library, inbox, "one-new");
  await button(library, "Choose another folder").click();
  await card(library).getByRole("combobox").selectOption(later);
  await card(library).getByRole("button", { name: "Move to folder", exact: true }).click();
  await button(library, "Keep move").click();
  expect(await parent(library, id)).toBe(later);
  const second = await create(library, inbox, "two-new");
  await expect(card(library)).toContainText("Other bookmarks / Read later");
  await button(library, "Keep here").click();
  await expect(card(library)).toHaveCount(0);
  expect(await parent(library, second)).toBe(inbox);
  expect(await rules(library)).toContainEqual(
    expect.objectContaining({ folderName: "Inbox", taught: true }),
  );
  const third = await create(library, later, "three-new");
  await expect(card(library)).toContainText("Other bookmarks / Inbox");
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { url: "https://unrelated.test/" }),
    third,
  );
  await expect(card(library)).toHaveCount(0);
  await expect.poll(() => badge(library)).toBe("");
  expect(await parent(library, third)).toBe(later);
});

test("a second suggestion can replace the prior Undo only with explicit consent", async ({
  library,
  site,
}) => {
  const { inbox, research } = await prepare(library);
  await site.bringToFront();
  const previous = await create(library, inbox, "saved");
  await expectSuggestion(library, site);
  await clickCard(library, site, "button.primary", "Move here");
  await expect.poll(() => inspectCard(library, "button.undo")).toMatchObject({ text: "Undo" });
  // A second native save with no intervening Keep move.
  const next = await create(library, inbox, "saved");
  await expect.poll(() => inspectCard(library, "input.replace")).toMatchObject({ disabled: false });
  expect(await inspectCard(library, "button.primary")).toMatchObject({ disabled: true });
  await site.waitForTimeout(500);
  const consent = await inspectCard(library, "input.replace");
  await site.mouse.click(consent!.x, consent!.y);
  expect(await parent(library, next)).toBe(inbox);
  await clickCard(library, site, "button.primary", "Move here");
  await expect.poll(() => parent(library, next)).toBe(research);
  await expect.poll(() => inspectCard(library, "button.undo")).toMatchObject({ text: "Undo" });
  await site.waitForTimeout(500);
  await clickCard(library, site, "button.undo", "Undo");
  await expect.poll(() => parent(library, next)).toBe(inbox);
  expect(await parent(library, previous)).toBe(research);
});

test("only opted-in declared metadata becomes searchable on a saved page", async ({
  library,
  site,
}) => {
  const { inbox } = await prepare(library);
  await library.bringToFront();
  await openPreferences(library);
  const capture = library.getByRole("switch", { name: "Capture page descriptions when saving" });
  await expect(capture).not.toBeChecked();
  await capture.click();
  await expect(capture).toBeChecked();
  await site.bringToFront();
  await site.evaluate(() => {
    const tag = document.createElement("meta");
    tag.name = "description";
    tag.content = "Chromatic halftones";
    document.head.append(tag);
    document.body.append("Apricot specimens");
  });
  await site.getByRole("textbox", { name: "Draft" }).fill("Marigold");
  await create(library, inbox, "saved");
  await expectSuggestion(library, site);
  await library.bringToFront();
  await library.reload();
  const search = library.getByRole("searchbox", { name: "Search bookmarks" });
  const saved = library.getByRole("article", { name: "Designing a type scale" });
  await search.fill("halftones");
  await expect(saved).toBeVisible();
  for (const term of ["specimens", "Marigold"]) {
    await search.fill(term);
    await expect(saved).toHaveCount(0);
  }
});
