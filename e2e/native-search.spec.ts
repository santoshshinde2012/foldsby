import { expect, test } from "./fixtures";

test("a narrow search shows the saved site and the destination folder without clipping", async ({
  library,
}) => {
  await library.setViewportSize({ width: 340, height: 780 });
  // A narrow tab still belongs to the browser, never the side panel.
  await expect(library.locator("#panel-address-help")).toHaveCount(0);
  await expect(library.getByText(/address bar, type fb/)).toBeVisible();
  const before = await library.evaluate(async () => {
    const learn = await chrome.bookmarks.create({ title: "Learn" });
    const patterns = await chrome.bookmarks.create({
      title: "Design Patterns",
      parentId: learn.id,
    });
    await chrome.bookmarks.create({
      parentId: patterns.id,
      title: "Decorator Design Pattern",
      url: "https://sourcemaking.com/design_patterns/decorator",
    });
    await chrome.bookmarks.create({
      title: "System Design Primer",
      url: "https://github.com/donnemartin/system-design-primer",
    });
    return chrome.bookmarks.getTree();
  });
  const search = library.getByRole("searchbox");
  await search.fill("Decorator Design Pattern");
  const row = library.getByRole("article", { name: "Decorator Design Pattern" });
  await expect(row).toBeVisible();
  await expect(library.getByText(/address bar, type fb/)).toBeHidden();
  const host = row.getByTitle("sourcemaking.com", { exact: true });
  expect(await host.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const path = row.getByTitle(/Learn \/ Design Patterns$/).filter({ visible: true });
  await expect(path).toHaveText("Design Patterns");
  expect(await path.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await search.fill("system design");
  await expect(row).toBeHidden();
  await expect(library.getByRole("article", { name: "System Design Primer" })).toBeVisible();
  expect(await library.evaluate(() => chrome.bookmarks.getTree())).toEqual(before);
});

test("Show all bookmarks restores the entire library after filters hide every match", async ({
  library,
}) => {
  await library.evaluate(async () => {
    await chrome.bookmarks.create({
      title: "Recent Decorator",
      url: "https://patterns.test/decorator",
    });
  });
  const search = library.getByRole("searchbox");
  await library.getByRole("button", { name: "Filters", exact: true }).click();
  const older = library.getByRole("button", { name: "Older than 6 months" });
  const untagged = library.getByRole("button", { name: "Untagged" });
  await expect(library.getByRole("article", { name: "Recent Decorator" })).toBeVisible();
  await older.click();
  await untagged.click();
  await search.fill("decorator");
  await library.getByRole("button", { name: "Show all bookmarks" }).click();
  await expect(older).toHaveAttribute("aria-pressed", "false");
  await expect(untagged).toHaveAttribute("aria-pressed", "false");
  await expect(search).toBeFocused();
  await expect(library.getByRole("article", { name: "Recent Decorator" })).toBeVisible();
  await older.click();
  await library.getByRole("button", { name: "Show all bookmarks" }).click();
  await expect(library.getByRole("article", { name: "Recent Decorator" })).toBeVisible();
});

test("the keyboard applies actions to the visibly focused result and preserves button Enter", async ({
  library,
  context,
}) => {
  await library.evaluate(async () => {
    await chrome.bookmarks.create({ title: "Pattern A", url: "https://local.test/a" });
    await chrome.bookmarks.create({ title: "Pattern B", url: "https://local.test/b" });
  });
  await library.getByRole("searchbox").fill("pattern");
  const target = library.getByRole("article", { name: "Pattern A" });
  await target.getByRole("link").focus();
  await library.keyboard.press("n");
  const dialog = library.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 1800 });
  await expect(dialog.getByText("Pattern A", { exact: true })).toBeVisible();
  await library.keyboard.press("Escape");
  const count = context.pages().length;
  await library.getByRole("searchbox").press("ArrowDown");
  await target.getByRole("button", { name: "Bookmark context · Tags" }).press("Enter");
  await expect(dialog).toBeVisible({ timeout: 1800 });
  expect(context.pages()).toHaveLength(count);
});
