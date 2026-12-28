import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { readStoredRules } from "./stored-rules";

async function seed(page: Page) {
  const ids = await page.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (f) => f.folderType === "other",
    )!;
    const inbox = await chrome.bookmarks.create({ parentId: root.id, title: "Inbox" });
    const react = await chrome.bookmarks.create({ parentId: root.id, title: "React" });
    const save = (title: string, url: string) =>
      chrome.bookmarks.create({ parentId: inbox.id, title, url });
    const first = await save("React hooks guide", "https://reference.test/react/hooks");
    const copy = await save("Saved copy", first.url + "?utm_source=email");
    const related = await save("Hooks and rendering", "https://components.test/rendering");
    const route = await save("Separate fragment", first.url + "#routing");
    return {
      first: first.id,
      copy: copy.id,
      inbox: inbox.id,
      react: react.id,
      related: related.id,
      route: route.id,
    };
  });
  await expect(page.getByRole("link", { name: "Separate fragment" })).toBeVisible();
  return ids;
}

const row = (page: Page, name: string) => page.getByRole("article", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("folder proposal needs approval and Undo restores the original folder and rules after reload", async ({
  library,
}) => {
  const ids = await seed(library);
  const parent = () =>
    library.evaluate(async (id) => (await chrome.bookmarks.get(id))[0]?.parentId, ids.first);
  const ruleCount = async () => (await readStoredRules(library)).length;
  await button(library, "Review filing").click();
  const article = row(library, "React hooks guide");
  await article.getByRole("button", { name: "Review move" }).click();
  const dialog = library.getByRole("dialog");
  await expect(dialog.getByRole("combobox")).toHaveValue(ids.react);
  expect(await parent()).toBe(ids.inbox);
  expect(await ruleCount()).toBe(0);
  await dialog.getByRole("button", { name: "Move to folder" }).click();
  await expect(button(library, "Keep move")).toBeVisible();
  expect(await parent()).toBe(ids.react);
  expect(await ruleCount()).toBeGreaterThan(0);
  await library.reload();
  await button(library, "Undo").click();
  await expect(button(library, "Keep move")).toHaveCount(0);
  expect(await parent()).toBe(ids.inbox);
  await expect.poll(ruleCount).toBe(0);
});

test("a stale filing proposal cannot empty a folder, but another explicit destination still works", async ({
  library,
}) => {
  const ids = await seed(library);
  const alternate = await library.evaluate(async (sourceId) => {
    const [source] = await chrome.bookmarks.get(sourceId);
    return (
      await chrome.bookmarks.create({ parentId: source!.parentId!, title: "Manual destination" })
    ).id;
  }, ids.inbox);
  // Wait for the new destination to enter the library snapshot before
  // opening a dialog that intentionally freezes the reviewed choices.
  await expect(
    library.locator("option").filter({ hasText: "Manual destination" }).first(),
  ).toBeAttached();
  const parent = () =>
    library.evaluate(async (id) => (await chrome.bookmarks.get(id))[0]?.parentId, ids.first);
  await button(library, "Review filing").click();
  await row(library, "React hooks guide").getByRole("button", { name: "Review move" }).click();
  const dialog = library.getByRole("dialog");
  const picker = dialog.getByRole("combobox");
  const approve = dialog.getByRole("button", { name: "Move to folder" });
  await expect(picker).toHaveValue(ids.react);

  // Simulate a native edit in another tab while the reviewed dialog is open.
  await library.evaluate(
    async (siblings) => {
      for (const id of siblings) await chrome.bookmarks.remove(id);
    },
    [ids.copy, ids.related, ids.route],
  );
  await approve.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  expect(await parent()).toBe(ids.inbox);
  expect(await readStoredRules(library)).toEqual([]);
  await expect(button(library, "Keep move")).toHaveCount(0);

  await picker.selectOption(alternate);
  await approve.click();
  await expect(button(library, "Keep move")).toBeVisible();
  expect(await parent()).toBe(alternate);
  await button(library, "Undo").click();
  await expect.poll(parent).toBe(ids.inbox);
});

test("a title match reveals all tracked copies and deleting one never removes the last reviewed copy", async ({
  library,
}) => {
  const ids = await seed(library);
  await button(library, "Review duplicates").click();
  await library.getByRole("searchbox").fill("hooks");
  await expect(row(library, "Separate fragment")).toHaveCount(0);
  await expect(row(library, "React hooks guide")).toBeVisible();
  await row(library, "Saved copy").getByRole("button", { name: "More actions" }).click();
  await button(library, "Delete").click();
  await expect(button(library, "Keep")).toBeFocused();
  await library.evaluate((id) => chrome.bookmarks.remove(id), ids.first);
  await button(library, "Delete for good").click();
  await expect(library.getByRole("dialog").getByRole("alert")).toBeVisible();
  expect(
    await library.evaluate(async (id) => (await chrome.bookmarks.get(id))[0]?.title, ids.copy),
  ).toBe("Saved copy");
});

test("notes are searchable after reload, enrich related results, and pause if the URL changes", async ({
  library,
}) => {
  const ids = await seed(library);
  const article = row(library, "Hooks and rendering");
  await article.getByRole("button", { name: "Note", exact: true }).click();
  const dialog = library.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Quicksilver");
  await button(library, "Save changes").click();
  await expect(article).toContainText("Quicksilver");
  await library.reload();
  await library.getByRole("searchbox").fill("Quicksilver");
  await expect(article).toBeVisible();
  await expect(library.getByRole("article")).toHaveCount(1);
  await library.evaluate(() =>
    chrome.bookmarks.create({ title: "Quicksilver notes", url: "https://notes.test/research" }),
  );
  await expect(library.getByRole("article")).toHaveCount(2);
  await article.getByRole("button", { name: "Related bookmarks" }).click();
  await expect(dialog.getByRole("link", { name: "Quicksilver notes" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "React hooks guide" })).toBeVisible();
  await library.keyboard.press("Escape");
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { url: "https://new.test/changed" }),
    ids.related,
  );
  await expect(article).toHaveCount(0);
  await library.getByRole("searchbox").clear();
  await button(library, "With notes").click();
  await expect(library.getByText("Saved notes to review")).toBeVisible();
  await expect(library.getByText("Quicksilver", { exact: true })).toBeVisible();
  await button(library, "Approve new URL").click();
  await expect(article).toContainText("Quicksilver");
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { url: "chrome://settings/" }),
    ids.related,
  );
  await expect(library.getByText("chrome://settings/", { exact: true })).toBeVisible();
  await expect(library.getByText("Quicksilver", { exact: true })).toBeVisible();
  await expect(button(library, "Approve new URL")).toHaveCount(0);
});

test("manual filing warns about the last page in a branch and still accepts one click", async ({
  library,
}) => {
  const ids = await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (f) => f.folderType === "other",
    )!;
    const parent = await chrome.bookmarks.create({ parentId: root.id, title: "Projects" });
    const source = await chrome.bookmarks.create({ parentId: parent.id, title: "Clippings" });
    const nested = await chrome.bookmarks.create({ parentId: source.id, title: "Archive" });
    await chrome.bookmarks.create({
      parentId: source.id,
      title: "Field journal",
      url: "https://journal.test/field",
    });
    return { root: root.id, nested: nested.id };
  });
  const article = row(library, "Field journal");
  await article.getByRole("button", { name: "Move to folder" }).click();
  const dialog = library.getByRole("dialog");
  const picker = dialog.getByRole("combobox");
  await picker.selectOption(ids.nested);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await picker.selectOption(ids.root);
  const warning = dialog.getByRole("alert");
  await expect(warning).toContainText("Folders that will have no bookmarks after this move");
  await expect(warning.getByRole("listitem")).toHaveText([
    "Other bookmarks / Projects / Clippings",
    "Other bookmarks / Projects",
  ]);
  await dialog.getByRole("button", { name: "Move to folder" }).click();
  await expect(button(library, "Keep move")).toBeVisible();
  await button(library, "Undo").click();
  await expect(article).toContainText("Clippings");
});

test("the move picker omits unnamed folders that cannot teach a filing rule", async ({
  library,
}) => {
  const ids = await seed(library);
  const blank = await library.evaluate(
    async (id) => (await chrome.bookmarks.create({ parentId: id, title: "" })).id,
    ids.inbox,
  );
  await library.reload();
  await row(library, "Hooks and rendering").getByRole("button", { name: "Move to folder" }).click();
  const options = library.getByRole("dialog").locator("option");
  const destinations = await options.evaluateAll((items) =>
    items.map((item) => item.getAttribute("value")),
  );
  expect(destinations).toContain(ids.react);
  expect(destinations).not.toContain(blank);
});

test("stale title and stale move approvals are refused, then a new move can be kept", async ({
  library,
}) => {
  const ids = await seed(library);
  const dialog = library.getByRole("dialog");
  await row(library, "Saved copy").getByRole("button", { name: "More actions" }).click();
  await dialog.getByRole("textbox").fill("Local rename");
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { title: "External change" }),
    ids.copy,
  );
  await button(library, "Rename").click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await button(library, "Close").click();
  const moved = row(library, "External change");
  const chooseFolder = async () => {
    await moved.getByRole("button", { name: "Move to folder" }).click();
    await dialog.getByRole("combobox").selectOption(ids.react);
  };
  await chooseFolder();
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { title: "New destination" }),
    ids.react,
  );
  await dialog.getByRole("button", { name: "Move to folder" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await button(library, "Close").click();
  await chooseFolder();
  await expect(dialog.getByText(/New destination$/).last()).toBeVisible();
  await dialog.getByRole("button", { name: "Move to folder" }).click();
  await button(library, "Keep move").click();
  await expect(button(library, "Undo")).toHaveCount(0);
  await expect(moved).toContainText("New destination");
  await library.reload();
  await expect(moved).toContainText("New destination");
  await expect(button(library, "Undo")).toHaveCount(0);
});

test("keyboard search, unsafe bookmarks, dark theme and small screens", async ({ library }) => {
  await seed(library);
  await library.evaluate(() =>
    chrome.bookmarks.create({ title: "Bookmarklet", url: "javascript:void(0)" }),
  );
  const unsafe = row(library, "Bookmarklet");
  await expect(unsafe).toBeVisible();
  await expect(unsafe.getByRole("link")).toHaveCount(0);
  const search = library.getByRole("searchbox");
  await search.fill("rendering");
  await search.press("ArrowDown");
  await expect(library.getByRole("link", { name: "Hooks and rendering" })).toBeFocused();
  await library.keyboard.press("ArrowUp");
  await expect(search).toBeFocused();
  await library.getByRole("combobox", { name: "Theme" }).selectOption("dark");
  await library.reload();
  await expect(library.locator("html")).toHaveClass(/dark/);
  await library.setViewportSize({ width: 360, height: 780 });
  await expect(library.getByRole("combobox", { name: "Folder scope" })).toBeVisible();
  await row(library, "Saved copy").getByRole("button", { name: "More actions" }).click();
  expect(await library.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
    true,
  );
  await library.getByRole("dialog").getByRole("textbox").fill("Fresh name");
  await button(library, "Rename").click();
  await expect(row(library, "Fresh name")).toBeVisible();
  await row(library, "Fresh name").getByRole("button", { name: "More actions" }).click();
  await button(library, "Delete").click();
  await button(library, "Delete for good").click();
  await expect(row(library, "Fresh name")).toHaveCount(0);
});

test("recurring subjects become local search shortcuts, scoped to the chosen folder", async ({
  library,
}) => {
  const folder = await library.evaluate(async () => {
    const parent = await chrome.bookmarks.create({ title: "Field notes" });
    await chrome.bookmarks.create({
      parentId: parent.id,
      title: "React effects",
      url: "https://components.test/a",
    });
    await chrome.bookmarks.create({ title: "React performance", url: "https://bench.test/b" });
    await chrome.bookmarks.create({ title: "Cycling routes", url: "https://outdoors.test/c" });
    return parent.title;
  });
  const suggestions = library.getByRole("region", { name: "Suggested searches" });
  await suggestions.getByRole("button", { name: "React", exact: true }).click();
  await expect(library.getByRole("searchbox")).toHaveValue("React");
  await expect(library.getByRole("article")).toHaveCount(2);
  await library.getByRole("searchbox").press("Escape");
  await expect(suggestions).toBeVisible();
  await library
    .getByRole("navigation", { name: "Folders" })
    .getByRole("button", { name: new RegExp(folder) })
    .click();
  await expect(library.getByRole("article")).toHaveCount(1);
  await expect(suggestions).toHaveCount(0);
  await library.getByRole("searchbox").fill("   last week");
  await expect(library.getByText(/Results are ranked toward this window/)).toBeVisible();
});

test("Undo preserves later native edits and lets the user retry after reload", async ({
  library,
}) => {
  const ids = await seed(library);
  const item = row(library, "React hooks guide");
  await item.getByRole("button", { name: "Move to folder" }).click();
  const dialog = library.getByRole("dialog");
  await dialog.getByRole("combobox").selectOption(ids.react);
  await dialog.getByRole("button", { name: "Move to folder" }).click();
  await expect(button(library, "Keep move")).toBeVisible();
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { title: "Edited during review" }),
    ids.first,
  );
  await expect(row(library, "Edited during review")).toBeVisible();
  await button(library, "Undo").click();
  await expect(library.getByText("Couldn’t undo that move.")).toBeVisible();
  await library.reload();
  await expect(button(library, "Undo")).toBeVisible();
  const current = await library.evaluate(
    async (id) => (await chrome.bookmarks.get(id))[0],
    ids.first,
  );
  expect(current).toMatchObject({ parentId: ids.react, title: "Edited during review" });
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { title: "React hooks guide" }),
    ids.first,
  );
  await expect(button(library, "Keep move")).toBeVisible();
  await button(library, "Undo").click();
  await expect(button(library, "Keep move")).toHaveCount(0);
  await expect(item).toContainText("Inbox");
});

test("the system theme follows the OS and a manual choice reaches another open library", async ({
  library,
}) => {
  const theme = library.getByRole("combobox", { name: "Theme" });
  await library.emulateMedia({ colorScheme: "light" });
  await theme.selectOption("system");
  await library.emulateMedia({ colorScheme: "dark" });
  await expect(library.locator("html")).toHaveClass(/dark/);
  const other = await library.context().newPage();
  await other.goto(library.url());
  await other.getByRole("combobox", { name: "Theme" }).selectOption("light");
  await expect(theme).toHaveValue("light");
  await expect(library.locator("html")).not.toHaveClass(/dark/);
});
