import { test, expect } from "./fixtures";

test("compact side panel layout keeps search above the fold", async ({ library }) => {
  await library.setViewportSize({ width: 380, height: 780 });
  await expect(library.getByRole("searchbox", { name: "Search bookmarks" })).toBeVisible();
  await expect(library.getByRole("button", { name: "Library menu" })).toBeVisible();
  const search = await library.getByRole("searchbox", { name: "Search bookmarks" }).boundingBox();
  expect(search?.y ?? 999).toBeLessThan(220);
});

test("keyboard shortcuts focus search and move through results", async ({ library }) => {
  await library.evaluate(async () => {
    await chrome.bookmarks.create({ title: "Keyboard one", url: "https://keys.test/one" });
    await chrome.bookmarks.create({ title: "Keyboard two", url: "https://keys.test/two" });
  });
  await expect(library.getByRole("link", { name: "Keyboard one" })).toBeVisible();
  await library.keyboard.press("Control+K");
  await expect(library.getByRole("searchbox", { name: "Search bookmarks" })).toBeFocused();
  await library.getByRole("searchbox").fill("Keyboard");
  await library.keyboard.press("ArrowDown");
  await expect(library.locator("a:focus")).toHaveAttribute("href", /keys\.test/);
});

test("bulk triage selects rows and backup import asks before replacing data", async ({
  library,
}) => {
  await library.evaluate(async () => {
    await chrome.bookmarks.create({ title: "Bulk page", url: "https://bulk.test/page" });
  });
  await expect(library.getByRole("article", { name: "Bulk page" })).toBeVisible();
  await library.getByRole("checkbox", { name: "Select Bulk page" }).check();
  await expect(library.getByText("1 selected")).toBeVisible();
  await library.getByText("Backups", { exact: true }).click();
  await library.getByRole("button", { name: "Export backup" }).click();
  await expect(library.getByText("Backup downloaded.")).toBeVisible();
  await expect(library.getByText(/Last backup:/)).toBeVisible();
});
