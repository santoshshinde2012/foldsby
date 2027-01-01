import { expect, test } from "./fixtures";

test("an expanded folder search finds descendants of a closed branch and reveals the chosen folder", async ({
  library,
}) => {
  const before = await library.evaluate(async () => {
    const root = await chrome.bookmarks.create({ title: "Learn" });
    const branch = await chrome.bookmarks.create({ title: "Patterns", parentId: root.id });
    await chrome.bookmarks.create({
      title: "Decorator Design Pattern",
      parentId: branch.id,
      url: "https://patterns.test/decorator",
    });
    for (let i = 0; i < 11; i++) await chrome.bookmarks.create({ title: "Group " + i });
    return chrome.bookmarks.getTree();
  });
  const rail = library.getByRole("navigation", { name: "Folders" });
  const leaf = rail.getByRole("button", { name: /Patterns/ });
  await expect(leaf).toBeVisible();
  await rail
    .getByRole("button", { name: "Collapse folder" })
    .and(rail.locator('[aria-description$="/ Learn"]'))
    .click();
  await expect(leaf).toBeHidden();
  const input = rail.getByLabel("Filter folders");
  await input.fill("patterns");
  await leaf.click();
  await expect(input).toHaveValue("");
  await expect(leaf).toHaveAttribute("aria-current", "true");
  await expect(library.getByRole("article")).toHaveCount(1);
  expect(await library.evaluate(() => chrome.bookmarks.getTree())).toEqual(before);
});

test("search stays in place and highlights matching words safely from desktop to side panel", async ({
  library,
}) => {
  const title = "Decorator Design Pattern <img>";
  await library.evaluate(async (name) => {
    const f = await chrome.bookmarks.create({ title: "Structural patterns" });
    await chrome.bookmarks.create({
      title: name,
      url: "https://design.test/wrappers",
      parentId: f.id,
    });
  }, title);
  const link = library.getByRole("link", { name: title, exact: true });
  await expect(link).toBeVisible();
  const search = library.getByRole("searchbox", { name: "Search bookmarks" });
  for (const width of [1280, 1024, 768, 380, 320]) {
    await library.setViewportSize({ width, height: 760 });
    await search.clear();
    await expect(library.getByRole("button", { name: "Review folder names" })).toBeVisible({
      visible: width >= 768,
    });
    const y = (await search.boundingBox())!.y;
    await search.fill("design pattern");
    await expect(link.locator("mark")).toHaveText(["Design", "Pattern"]);
    expect((await search.boundingBox())!.y).toEqual(y);
    const tips = library.getByRole("button", { name: "Search tips" });
    await tips.click();
    await expect(tips).toHaveAttribute("aria-expanded", "true");
    await expect(library.getByText(/In the address bar, type fb and press Tab/)).toBeVisible();
    await expect(search).toHaveValue("design pattern");
    await expect(link.locator("img")).toHaveCount(0);
    expect(await library.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await tips.click();
    await expect(tips).toHaveAttribute("aria-expanded", "false");
    await expect(link).toBeVisible();
  }
  const row = library.getByRole("article", { name: title });
  await row.getByRole("button", { name: "More actions" }).click();
  const dialog = library.getByRole("dialog");
  await dialog.getByRole("button", { name: "Note", exact: true }).click();
  await expect(dialog.getByRole("textbox")).toHaveValue("");
  await library.keyboard.press("Escape");
  await library.getByRole("button", { name: "Library menu" }).click();
  const drawer = library.getByRole("dialog", { name: "Library menu" });
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: "With notes" }).click();
  await expect(drawer).toBeHidden();
  await expect(search).toHaveValue("design pattern");
});

test("switching from folder settings to preferences and back keeps the draft and selection", async ({
  library,
}) => {
  await library.evaluate(async () => {
    await chrome.bookmarks.create({ title: "Architecture" });
    await chrome.bookmarks.create({ title: "Illustration" });
  });
  await expect(library.getByRole("button", { name: /Illustration/ })).toBeVisible();
  await library.getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = library.getByRole("dialog");
  const filter = dialog.getByLabel("Filter folders");
  await filter.fill("Illus");
  await dialog.getByRole("button", { name: /Illustration/ }).click();
  await dialog.getByLabel("Search context").fill("sketching");
  await dialog.getByRole("button", { name: "Preferences", exact: true }).click();
  await dialog.getByRole("button", { name: "Folders & search", exact: true }).click();
  await expect(filter).toHaveValue("Illus");
  await expect(dialog.getByLabel("Folder name", { exact: true })).toHaveValue("Illustration");
  await expect(dialog.getByLabel("Search context")).toHaveValue("sketching");
});

test("the library shows one label for plural aliases while keeping both queries searchable", async ({
  library,
}) => {
  await library.evaluate(async () => {
    await chrome.bookmarks.create({
      title: "Adapter Design Pattern",
      url: "https://sourcemaking.com/design_patterns/adapter",
    });
  });
  const row = library.getByRole("article", { name: "Adapter Design Pattern" });
  for (const query of ["design patterns", "design pattern"]) {
    await library.getByRole("searchbox").fill(query);
    await expect(row.getByText("Design Patterns", { exact: true })).toBeVisible();
    await expect(row.getByText("Design pattern", { exact: true })).toHaveCount(0, { timeout: 900 });
  }
});
