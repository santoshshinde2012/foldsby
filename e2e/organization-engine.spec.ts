import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function review(page: Page, lastBookmark: string) {
  // Settings captures the library snapshot on open. Wait for the last create event.
  await expect(page.getByRole("link", { name: lastBookmark, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "Settings" });
  await modal.getByRole("button", { name: /^Review suggestions/ }).click();
  await expect(modal.getByRole("heading", { name: "Folder suggestions" })).toBeVisible();
  return modal;
}

test("preview a versioned sibling and move its whole subtree without renaming or adding keywords", async ({
  library,
}) => {
  const { vue, version } = await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (node) => node.folderType === "other",
    )!;
    const vue = await chrome.bookmarks.create({ parentId: root.id, title: "Vue" });
    const version = await chrome.bookmarks.create({ parentId: root.id, title: "Vue3" });
    const add = (parentId: string, title: string, slug: string) =>
      chrome.bookmarks.create({ parentId, title, url: "https://vuejs.org/guide/" + slug });
    await add(vue.id, "Vue introduction", "introduction");
    await add(vue.id, "Vue essentials", "essentials");
    await add(version.id, "Vue 3 reactivity", "reactivity");
    await add(version.id, "Vue 3 components", "components");
    const examples = await chrome.bookmarks.create({ parentId: version.id, title: "Examples" });
    await add(examples.id, "Vue 3 composition example", "composition");
    return { vue: vue.id, version: version.id };
  });
  const read = () =>
    library.evaluate(async (id) => {
      const [branch] = await chrome.bookmarks.getSubTree(id);
      return {
        title: branch!.title,
        parentId: branch!.parentId,
        children: branch!.children!.map((child) => ({
          id: child.id,
          title: child.title,
          nested: child.children?.map((page) => page.id),
        })),
        contexts: await chrome.storage.local.get("bookmarks.folderContexts"),
      };
    }, version);
  const original = await read();
  const modal = await review(library, "Vue 3 composition example");
  const row = modal.getByRole("group", { name: "Other bookmarks / Vue3", exact: true });
  const rename = row.getByRole("checkbox", { name: /Folder name.*Vue3.*Vue 3$/ });
  const move = row.getByRole("checkbox", { name: /Move under.*Other bookmarks \/ Vue$/ });
  await expect(rename).toBeChecked();
  await expect(move).toBeChecked();
  const paths = modal.getByText(/^Affected folder paths/);
  await paths.click();
  await expect(
    modal.getByText("Other bookmarks / Vue / Vue 3 / Examples", { exact: true }),
  ).toBeVisible();
  expect(await read()).toEqual(original);

  await modal.getByRole("button", { name: "Deselect all" }).click();
  await move.check();
  await expect(rename).not.toBeChecked();
  await expect(modal.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await paths.click();
  const movedPath = modal.getByText("Other bookmarks / Vue / Vue3 / Examples", { exact: true });
  await expect(movedPath).toBeVisible();
  expect(await read()).toEqual(original);

  await modal.getByRole("button", { name: "Review changes · 1", exact: true }).click();
  await expect(movedPath).toBeVisible();
  expect(await read()).toEqual(original);
  await modal.getByRole("button", { name: "Apply selected · 1", exact: true }).click();
  const undo = modal.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  await expect(movedPath).toBeVisible();
  expect(await read()).toEqual({ ...original, parentId: vue });
  await undo.click();
  await expect(modal.getByText("Changes undone")).toBeVisible();
  expect(await read()).toEqual(original);
});

test("direct React pages do not rename a mixed Links branch or tag its Travel bookmarks", async ({
  library,
}) => {
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (node) => node.folderType === "other",
    )!;
    // A safe change elsewhere lets us apply the full review and check the saved results.
    const reading = await chrome.bookmarks.create({ parentId: root.id, title: "reading__list" });
    await chrome.bookmarks.create({
      parentId: reading.id,
      title: "Painting in watercolour",
      url: "https://paint.test/lessons",
    });
    const links = await chrome.bookmarks.create({ parentId: root.id, title: "Links" });
    for (const topic of ["state", "effects"]) {
      await chrome.bookmarks.create({
        parentId: links.id,
        title: "React hooks for " + topic,
        url: "https://react.dev/learn/" + topic,
      });
    }
    const travel = await chrome.bookmarks.create({ parentId: links.id, title: "Travel" });
    await chrome.bookmarks.create({
      parentId: travel.id,
      title: "Alpine walking routes",
      url: "https://trails.test/alps",
    });
  });
  const modal = await review(library, "Alpine walking routes");
  await expect(
    modal.getByRole("checkbox", { name: /Folder name.*reading__list.*Reading List/ }),
  ).toBeChecked();
  const links = modal.getByRole("group", { name: "Other bookmarks / Links", exact: true });
  await expect(links.getByRole("checkbox", { name: /Folder name|Add keywords/ })).toHaveCount(0);
  await modal.getByRole("button", { name: /^Review changes/ }).click();
  await modal.getByRole("button", { name: /^Apply selected/ }).click();
  await modal.getByRole("button", { name: "Keep changes" }).click();

  await library.reload();
  await library.getByRole("button", { name: "Settings", exact: true }).click();
  await modal.getByRole("button", { name: /^Links\b/ }).click();
  await expect(modal.getByLabel("Folder name")).toHaveValue("Links");
  await expect(modal.getByLabel("Search context")).toHaveValue("");
  await library.keyboard.press("Escape");
  await library.getByRole("searchbox").fill("React");
  await expect(library.getByRole("link", { name: /^React hooks/ })).toHaveCount(2);
  await expect(library.getByRole("link", { name: "Alpine walking routes" })).toHaveCount(0);
});

test("skipping a move cannot leave a shortened label outside its subject", async ({ library }) => {
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (n) => n.folderType === "other",
    )!;
    await chrome.bookmarks.create({ parentId: root.id, title: "React" });
    const f = await chrome.bookmarks.create({ parentId: root.id, title: "React Form Validation" });
    for (const kind of ["fields", "forms"])
      await chrome.bookmarks.create({
        parentId: f.id,
        title: "React validation " + kind,
        url: "https://react.dev/" + kind,
      });
  });
  const modal = await review(library, "React validation forms");
  const move = modal.getByRole("checkbox", { name: /Move under/ });
  const rename = modal.getByRole("checkbox", { name: /Folder name/ });
  await expect(rename).toBeChecked();
  await move.uncheck();
  await expect(rename).not.toBeChecked();
  await expect(rename).toBeDisabled();
  await expect(modal.getByText("Select the move to shorten this name.")).toBeVisible();
  await move.check();
  await expect(rename).toBeEnabled();
  await expect(rename).not.toBeChecked();
  await rename.check();
  await modal.getByRole("button", { name: "Deselect all" }).click();
  await expect(rename).toBeDisabled();
  await expect(modal.getByRole("button", { name: "Review changes · 0" })).toBeDisabled();
});
