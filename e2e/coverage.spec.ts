import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";

const row = (page: Page, name: string) => page.getByRole("article", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function seedLibrary(page: Page) {
  const ids = await page.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (folder) => folder.folderType === "other",
    )!;
    const inbox = await chrome.bookmarks.create({ parentId: root.id, title: "Inbox" });
    const reading = await chrome.bookmarks.create({ parentId: root.id, title: "Reading" });
    const js = await chrome.bookmarks.create({
      parentId: inbox.id,
      title: "JavaScript handbook",
      url: "https://js.test/handbook",
    });
    const older = await chrome.bookmarks.create({
      parentId: inbox.id,
      title: "Older field notes",
      url: "https://notes.test/older",
    });
    const tagged = await chrome.bookmarks.create({
      parentId: inbox.id,
      title: "Tagged orchard",
      url: "https://garden.test/orchard",
    });
    const copy = await chrome.bookmarks.create({
      parentId: inbox.id,
      title: "Orchard copy",
      url: "https://garden.test/orchard?utm_source=mail",
    });
    return {
      inbox: inbox.id,
      reading: reading.id,
      js: js.id,
      older: older.id,
      tagged: tagged.id,
      copy: copy.id,
    };
  });
  await expect(row(page, "JavaScript handbook")).toBeVisible();
  return ids;
}

test("search tolerates a one-character typo and sort plus filters change the visible rows", async ({
  library,
}) => {
  await seedLibrary(library);
  await library.getByRole("searchbox").fill("javascrip");
  await expect(row(library, "JavaScript handbook")).toBeVisible();
  await expect(row(library, "Older field notes")).toHaveCount(0);
  await library.getByRole("searchbox").clear();
  await library.getByRole("combobox", { name: "Sort" }).selectOption("az");
  const titles = await library
    .getByRole("article")
    .evaluateAll((items) => items.map((item) => item.getAttribute("aria-label") ?? ""));
  expect(titles.indexOf("JavaScript handbook")).toBeGreaterThan(-1);
  expect(titles.indexOf("Older field notes")).toBeGreaterThan(-1);
  expect(titles.indexOf("JavaScript handbook")).toBeLessThan(titles.indexOf("Older field notes"));
  await row(library, "Tagged orchard").getByRole("button", { name: "Tags" }).click();
  await library.getByRole("dialog").getByRole("textbox").fill("garden");
  await button(library, "Save changes").click();
  await expect(row(library, "Tagged orchard")).toContainText("garden");
  await button(library, "Filters").click();
  await library.getByRole("button", { name: "garden", exact: true }).click();
  await expect(row(library, "Tagged orchard")).toBeVisible();
  await expect(row(library, "JavaScript handbook")).toHaveCount(0);
  await library.getByRole("button", { name: "garden", exact: true }).click();
  await button(library, "Untagged").click();
  await expect(row(library, "JavaScript handbook")).toBeVisible();
  await expect(row(library, "Tagged orchard")).toHaveCount(0);
});

test("keyboard shortcuts open move, tag and note dialogs", async ({ library }) => {
  await seedLibrary(library);
  await library.getByRole("searchbox").fill("handbook");
  await library.keyboard.press("ArrowDown");
  await expect(library.getByRole("link", { name: "JavaScript handbook" })).toBeFocused();
  await library.keyboard.press("n");
  await expect(library.getByRole("dialog")).toBeVisible();
  await library.keyboard.press("Escape");
  await library.getByRole("link", { name: "JavaScript handbook" }).focus();
  await library.keyboard.press("t");
  await expect(library.getByRole("dialog")).toBeVisible();
  await library.keyboard.press("Escape");
  await library.getByRole("link", { name: "JavaScript handbook" }).focus();
  await library.keyboard.press("m");
  await expect(library.getByRole("dialog").getByRole("combobox")).toBeVisible();
});

test("bulk move, tag and delete can be undone in the current session", async ({ library }) => {
  const ids = await seedLibrary(library);
  await library.getByRole("checkbox", { name: "Select JavaScript handbook" }).check();
  await library.getByRole("checkbox", { name: "Select Older field notes" }).check();
  await expect(library.getByText("2 selected")).toBeVisible();
  await library.getByRole("combobox", { name: "Move selected" }).selectOption(ids.reading);
  await button(library, "Move selected").click();
  await expect(row(library, "JavaScript handbook")).toContainText("Reading");
  await library.getByRole("checkbox", { name: "Select JavaScript handbook" }).check();
  await library.getByRole("textbox", { name: "Add tag" }).fill("docs");
  await button(library, "Add tag").click();
  await expect(row(library, "JavaScript handbook")).toContainText("docs");
  await library.getByRole("checkbox", { name: "Select Older field notes" }).check();
  await button(library, "Delete selected").click();
  await button(library, "Delete for good").click();
  await expect(row(library, "Older field notes")).toHaveCount(0);
  await expect(library.getByText("Selected bookmarks were deleted.")).toBeVisible();
  await button(library, "Undo").click();
  await expect(row(library, "Older field notes")).toBeVisible();
});

test("bulk moves list the folders left without bookmarks and require fresh confirmation", async ({
  library,
}) => {
  const ids = await seedLibrary(library);
  const select = (name: string) =>
    library.getByRole("checkbox", { name: "Select " + name, exact: true });
  for (const name of ["JavaScript handbook", "Older field notes", "Tagged orchard", "Orchard copy"])
    await select(name).check();
  const picker = library.getByRole("combobox", { name: "Move selected" });
  const move = button(library, "Move selected");
  const confirm = button(library, "Move anyway");
  const count = (id: string) =>
    library.evaluate(async (folderId) => (await chrome.bookmarks.getChildren(folderId)).length, id);
  await picker.selectOption(ids.reading);
  await move.click();
  const warning = library
    .getByRole("alert")
    .filter({ hasText: "Folders that will have no bookmarks" });
  await expect(warning).toContainText("Other bookmarks / Inbox");
  expect(await count(ids.inbox)).toBe(4);
  await button(library, "Cancel").click();
  await expect(confirm).toHaveCount(0);
  await move.click();
  await select("Orchard copy").uncheck();
  await expect(confirm).toHaveCount(0);
  await select("Orchard copy").check();
  await move.click();
  await picker.selectOption(ids.inbox);
  await expect(confirm).toHaveCount(0);
  expect(await count(ids.inbox)).toBe(4);
  await picker.selectOption(ids.reading);
  await move.click();
  await confirm.click();
  await expect.poll(() => count(ids.inbox)).toBe(0);
  expect(await count(ids.reading)).toBe(4);
});

test("duplicate deletion can be undone from the library banner", async ({ library }) => {
  await seedLibrary(library);
  await button(library, "Review duplicates").click();
  await row(library, "Orchard copy").getByRole("button", { name: "More actions" }).click();
  await button(library, "Delete").click();
  await button(library, "Delete for good").click();
  await expect(row(library, "Orchard copy")).toHaveCount(0);
  await expect(library.getByText("A duplicate bookmark was deleted.")).toBeVisible();
  await button(library, "Undo").click();
  await expect(row(library, "Orchard copy")).toBeVisible();
});

test("cleanup apply removes an empty folder and Undo restores it", async ({ library }) => {
  test.setTimeout(60_000);
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (folder) => folder.folderType === "other",
    )!;
    await chrome.bookmarks.create({ parentId: root.id, title: "Old notes" });
  });
  await library.getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = library.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("button", { name: "Review cleanup" }).click();
  await dialog.getByRole("button", { name: /^Empty folders/ }).click();
  await expect(dialog.getByText("Other bookmarks / Old notes")).toBeVisible();
  const apply = dialog.getByRole("button", { name: "Apply selected" });
  await expect(apply).toBeDisabled();
  await dialog.getByRole("checkbox", { name: /Old notes/ }).check();
  await apply.click();
  await expect(dialog.getByRole("alert")).toContainText("empty folders");
  await dialog.getByRole("button", { name: "Confirm empty folder removal" }).click();
  await expect(dialog.getByRole("button", { name: "Undo" })).toBeVisible();
  await expect
    .poll(() =>
      library.evaluate(async () =>
        (await chrome.bookmarks.getTree())
          .flatMap(function walk(node): string[] {
            return [node.title, ...(node.children ?? []).flatMap(walk)];
          })
          .includes("Old notes"),
      ),
    )
    .toBe(false);
  await dialog.getByRole("button", { name: "Undo" }).click();
  await expect
    .poll(() =>
      library.evaluate(async () =>
        (await chrome.bookmarks.getTree())
          .flatMap(function walk(node): string[] {
            return [node.title, ...(node.children ?? []).flatMap(walk)];
          })
          .includes("Old notes"),
      ),
    )
    .toBe(true);
});

test("backup import asks before replacing notes and restores them", async ({ library }) => {
  await seedLibrary(library);
  await row(library, "JavaScript handbook")
    .getByRole("button", { name: "Note", exact: true })
    .click();
  await library.getByRole("dialog").getByRole("textbox").fill("Keep this handbook");
  await button(library, "Save changes").click();
  const downloadPromise = library.waitForEvent("download");
  await library.getByText("Backups", { exact: true }).click();
  await button(library, "Export backup").click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).toBeTruthy();
  await row(library, "JavaScript handbook")
    .getByRole("button", { name: "Note", exact: true })
    .click();
  await library.getByRole("dialog").getByRole("textbox").fill("Temporary note");
  await button(library, "Save changes").click();
  await library.locator('input[type="file"]').setInputFiles(path!);
  await expect(
    library.getByText(
      "Importing a backup replaces notes, tags, folder keywords, filing rules and page descriptions stored on this device.",
    ),
  ).toBeVisible();
  await button(library, "Replace local data").click();
  await expect(library.getByText("Backup imported.")).toBeVisible();
  await library.getByRole("searchbox").fill("handbook");
  await expect(row(library, "JavaScript handbook")).toContainText("Keep this handbook");
});

test.describe("Optional access", { tag: "@linux-profile" }, () => {
  test.use({ grantSiteAccess: true });
  test("preferences can revoke and restore optional site access and page descriptions", async ({
    library,
  }) => {
    await library.getByRole("button", { name: "Settings", exact: true }).click();
    await library.getByRole("button", { name: "Preferences", exact: true }).click();
    const capture = library.getByRole("switch", { name: "Capture page descriptions when saving" });
    await expect(capture).toBeVisible();
    await capture.click();
    await expect(capture).toBeChecked();
    await button(library, "Revoke site access").click();
    await expect(library.getByText("Site access was revoked.")).toBeVisible();
    await expect(button(library, "Allow site access")).toBeVisible();
    expect(
      await library.evaluate(() =>
        chrome.permissions.contains({ origins: ["http://*/*", "https://*/*"] }),
      ),
    ).toBe(false);
    await expect(button(library, "Allow site access")).toBeVisible();
    // Headless Chromium cannot accept Chrome's native host-permission prompt.
    await button(library, "Allow site access").click();
    await expect(button(library, "Allow site access")).toBeVisible();
  });
});

test("the save popup stores a note and tags for the latest save", async ({ library, context }) => {
  await seedLibrary(library);
  await library.evaluate(async () => {
    await chrome.bookmarks.create({
      title: "Captured page",
      url: "https://capture.test/page",
    });
  });
  await expect
    .poll(() =>
      library.evaluate(
        async () =>
          (await chrome.storage.session.get("bookmarks.recentSave"))["bookmarks.recentSave"],
      ),
    )
    .toBeTruthy();
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 384, height: 720 });
  await popup.goto(library.url() + "?review");
  await expect(popup.getByRole("region", { name: "Add a note or tags" })).toBeVisible();
  await popup.getByRole("textbox", { name: "Why you saved this page" }).fill("Read later tonight");
  await popup.getByRole("textbox", { name: "Tags" }).fill("later");
  await popup.getByRole("button", { name: "Save note and tags" }).click();
  await expect(popup.getByText("Saved")).toBeVisible();
  await library.reload();
  await library.getByRole("searchbox").fill("Captured page");
  await expect(row(library, "Captured page")).toContainText("Read later tonight");
  await expect(row(library, "Captured page")).toContainText("later");
});

test("a large library stays searchable and the compact drawer opens", async ({ library }) => {
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (folder) => folder.folderType === "other",
    )!;
    for (let i = 0; i < 90; i++) {
      await chrome.bookmarks.create({
        parentId: root.id,
        title: i === 42 ? "Needle handbook" : `Shelf page ${i}`,
        url: `https://large.test/item-${i}`,
      });
    }
  });
  await expect(library.getByText("90 saved")).toBeVisible();
  await library.getByRole("searchbox").fill("Needle");
  await expect(row(library, "Needle handbook")).toBeVisible();
  await expect(library.getByRole("article")).toHaveCount(1);
  await library.setViewportSize({ width: 380, height: 780 });
  await button(library, "Library menu").click();
  await expect(library.getByRole("navigation", { name: "Local bookmark assistant" })).toBeVisible();
});

test("invalid or ambiguous backup data never reaches approval or overwrites local notes", async ({
  library,
}) => {
  await seedLibrary(library);
  await row(library, "JavaScript handbook")
    .getByRole("button", { name: "Note", exact: true })
    .click();
  await library.getByRole("dialog").getByRole("textbox").fill("Leave this intact");
  await button(library, "Save changes").click();
  await library.getByText("Backups", { exact: true }).click();
  const file = library.locator('input[type="file"]');
  const upload = (url: string) =>
    file.setInputFiles({
      name: "test.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          version: 1,
          exportedAt: 1,
          notes: [{ bookmarkId: "old", url, note: "Replaced" }],
          contexts: [],
          rules: [],
          tags: [],
          metadata: [],
        }),
      ),
    });
  const replace = button(library, "Replace local data");
  await upload("broken");
  await expect(library.getByText("That file is not a valid Foldsby backup.")).toBeVisible();
  await expect(replace).toHaveCount(0);
  const target = "https://js.test/handbook";
  await upload(target);
  await expect(replace).toBeVisible();
  await library.evaluate(async (url) => {
    await chrome.bookmarks.create({ title: "New copy", url });
  }, target);
  await replace.click();
  const conflict = library.getByText(
    "Some bookmarks or folders could not be matched safely. Check for missing or duplicate destinations.",
  );
  await expect(conflict).toBeVisible();
  await expect(replace).toHaveCount(0);
  await upload(target);
  await expect(conflict).toBeVisible();
  await expect(replace).toHaveCount(0);
  await library.reload();
  await expect(row(library, "JavaScript handbook")).toContainText("Leave this intact");
});
