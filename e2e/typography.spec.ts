import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// A computed font name alone still passes when Chrome falls back to a
// system face. Require the font to have loaded from the extension package.
async function expectGeist(page: Page, ...elements: Locator[]) {
  for (const element of [page.locator("body"), ...elements]) {
    await expect(element).toBeVisible();
    await expect(element).toHaveCSS("font-family", /^["']?Geist["']?(?:,|$)/);
  }
  const status = await page.evaluate(async () => {
    await document.fonts.ready;
    const loaded = Array.from(document.fonts).some(
      (face) => /^["']?Geist["']?$/.test(face.family) && face.status === "loaded",
    );
    // Chromium omits extension resources from Resource Timing. Check the
    // live stylesheet URLs alongside the actual loaded FontFace above.
    const sources = Array.from(document.styleSheets)
      .flatMap((sheet) => Array.from(sheet.cssRules))
      .filter(
        (rule): rule is CSSFontFaceRule =>
          rule instanceof CSSFontFaceRule && rule.style.getPropertyValue("font-family") === "Geist",
      )
      .map((rule) => rule.style.getPropertyValue("src"));
    const local =
      sources.length === 2 &&
      sources.every((src) =>
        /^url\("\/assets\/geist-latin(?:-ext)?-[\w-]+\.woff2"\) format\("woff2"\)$/.test(src),
      );
    return {
      loaded,
      local,
      online: navigator.onLine,
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
  expect(status).toEqual({ loaded: true, local: true, online: false, overflow: false });
}

test("Geist renders offline across the library, side panel, settings and save popup", async ({
  library,
  context,
}) => {
  await library.evaluate(async () => {
    const folder = await chrome.bookmarks.create({ title: "Reading" });
    await chrome.bookmarks.create({
      title: "Typography handbook",
      url: "https://books.test/handbook",
      parentId: folder.id,
    });
  });
  const heading = library.getByRole("heading", { name: "Foldsby", exact: true });
  const search = library.getByRole("searchbox", { name: "Search bookmarks" });
  const link = library.getByRole("link", { name: "Typography handbook" });
  await expectGeist(library, heading, search, link);
  const cover = await library.evaluate(async () => {
    const faces = await document.fonts.load("510 14px Geist", "Łódź");
    return faces.filter((face) => face.status === "loaded").length;
  });
  expect(cover).toBe(2);

  // Chrome serves the same extension entry point in a narrow side panel.
  await library.setViewportSize({ width: 320, height: 700 });
  await expectGeist(
    library,
    heading,
    search,
    library.getByRole("button", { name: "Library menu" }),
  );
  await library.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = library.getByRole("dialog", { name: "Settings" });
  await expectGeist(
    library,
    settings.getByRole("heading").first(),
    settings.getByLabel("Folder name"),
    settings.getByLabel("Parent folder"),
    settings.getByLabel("Search context"),
  );
  expect(await settings.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);

  await library.keyboard.press("Escape");
  await expect(settings).toBeHidden();
  await library.setViewportSize({ width: 1280, height: 800 });
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 384, height: 600 });
  await popup.goto(library.url() + "?review");
  await expectGeist(
    popup,
    popup.locator("main header").first(),
    popup.getByRole("textbox", { name: "Why you saved this page" }),
    popup.getByRole("button", { name: "Save note and tags" }),
  );
  await popup.setViewportSize({ width: 320, height: 600 });
  await expectGeist(popup, popup.getByRole("textbox", { name: "Tags" }));
  expect(
    await popup.getByRole("textbox", { name: "Tags" }).evaluate((field) => {
      const styles = getComputedStyle(field);
      const ctx = document.createElement("canvas").getContext("2d")!;
      ctx.font = styles.font;
      return (
        ctx.measureText(field.getAttribute("placeholder")!).width <=
        field.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight)
      );
    }),
  ).toBe(true);

  // A popup that stays open follows the same preference as other library views.
  const theme = library.getByRole("combobox", { name: "Theme" });
  await theme.selectOption("dark");
  await expect(popup.locator("html")).toHaveClass(/dark/);
  await theme.selectOption("light");
  await expect(popup.locator("html")).not.toHaveClass(/dark/);
});
