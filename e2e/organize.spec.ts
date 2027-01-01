import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function settings(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  return page.getByRole("dialog", { name: "Settings" });
}

async function prepare(page: Page) {
  const { folder, root, development, children } = await page.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (node) => node.folderType === "other",
    )!.id;
    const { id: folder } = await chrome.bookmarks.create({ parentId: root, title: "New folder" });
    const { id: development } = await chrome.bookmarks.create({
      parentId: root,
      title: "Development",
    });
    const children: string[] = [];
    for (const topic of ["forms", "effects", "state"]) {
      const { id } = await chrome.bookmarks.create({
        parentId: folder,
        url: "https://react.dev/learn/" + topic,
        title: "React hooks · " + topic,
      });
      children.push(id);
    }
    return { folder, root, development, children };
  });
  await expect(page.getByRole("link", { name: "React hooks · state" })).toBeVisible();
  const modal = await settings(page);
  const review = modal.getByRole("button", { name: "Review suggestions · 3" });
  await review.click();
  await expect(modal.getByRole("heading", { name: "Folder suggestions" })).toBeVisible();
  const read = () =>
    page.evaluate(async (id) => {
      const [node] = await chrome.bookmarks.getSubTree(id);
      return {
        title: node!.title,
        parentId: node!.parentId,
        children: node!.children!.map((child) => child.id),
      };
    }, folder);
  const original = { title: "New folder", parentId: root, children };
  return { modal, review, read, original, development };
}

test("preview all three suggestions before applying and undoing the entire batch", async ({
  library,
}) => {
  const { modal, read, original, development } = await prepare(library);
  await expect(modal.getByRole("checkbox")).toHaveCount(3);
  await expect(
    modal.getByRole("checkbox", { name: /Folder name.*New folder.*React/ }),
  ).toBeChecked();
  await expect(modal.getByRole("checkbox", { name: /Move under.*Development/ })).toBeChecked();
  await expect(modal.getByRole("checkbox", { name: /Add keywords.*Front End/ })).toBeChecked();

  await modal.getByRole("button", { name: "Deselect all" }).click();
  await expect(modal.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(modal.getByRole("button", { name: "Review changes · 0" })).toBeDisabled();
  await expect(modal.getByRole("button", { name: "Edit first" })).toBeDisabled();
  await modal.getByRole("button", { name: "Select all", exact: true }).click();
  await expect(modal.getByRole("checkbox", { checked: true })).toHaveCount(3);
  expect(await read()).toEqual(original);

  await expect(modal.getByRole("button", { name: /^Apply selected/ })).toHaveCount(0);
  await modal.getByRole("button", { name: "Review changes · 3" }).click();
  await expect(modal.getByRole("heading", { name: "Review changes" })).toBeVisible();
  await expect(modal.getByText("Other bookmarks / New folder", { exact: true })).toBeVisible();
  await expect(
    modal.getByText("Other bookmarks / Development / React", { exact: true }),
  ).toBeVisible();
  await expect(modal.getByText(/Front End/)).toBeVisible();
  expect(await read()).toEqual(original);
  await modal.getByRole("button", { name: "Apply selected · 3" }).click();
  await expect(modal.getByRole("button", { name: "Undo" })).toBeVisible();
  expect(await read()).toEqual({ ...original, title: "React", parentId: development });
  await expect(modal.getByText("Other bookmarks / Development / React")).toBeVisible();
  await expect(modal.getByText(/Front End/)).toBeVisible();
  await modal.getByRole("button", { name: "Undo" }).click();
  await expect(modal.getByText("Changes undone")).toBeVisible();
  expect(await read()).toEqual(original);
  await library.reload();
  const editor = await settings(library);
  await editor.getByRole("button", { name: /^New folder/ }).click();
  await expect(editor.getByLabel("Search context")).toHaveValue("");
});

test("approve only keywords in a narrow window and find the pages by their new context after reload", async ({
  library,
}) => {
  await library.setViewportSize({ width: 390, height: 800 });
  const { modal, original, read } = await prepare(library);
  expect(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await modal.getByRole("checkbox", { name: /Folder name/ }).uncheck();
  await modal.getByRole("checkbox", { name: /Move under/ }).uncheck();
  const preview = modal.getByRole("button", { name: "Review changes · 1" });
  await preview.click();
  await expect(
    modal.getByText(
      "Only search keywords will change. Chrome folder names and locations will stay the same.",
    ),
  ).toBeVisible();
  expect(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await read()).toEqual(original);
  await modal.getByRole("button", { name: "Back to suggestions" }).click();
  await expect(modal.getByRole("checkbox", { name: /Folder name/ })).not.toBeChecked();
  await expect(modal.getByRole("checkbox", { name: /Move under/ })).not.toBeChecked();
  await expect(modal.getByRole("checkbox", { name: /Add keywords/ })).toBeChecked();
  await preview.click();
  expect(await read()).toEqual(original);
  await modal.getByRole("button", { name: "Apply selected · 1" }).click();
  await modal.getByRole("button", { name: "Keep changes" }).click();
  expect(await read()).toEqual(original);

  await library.reload();
  // No seeded URL, title or folder contains "Front End".
  const search = library.getByRole("searchbox");
  await search.fill("front end effects");
  await expect(library.getByRole("article")).toHaveCount(1);
  await expect(library.getByRole("link", { name: "React hooks · effects" })).toBeVisible();
  await search.fill("front end");
  await expect(library.getByRole("article")).toHaveCount(3);
});

test("back discards proposals and Edit first carries only selected fields into manual review", async ({
  library,
}) => {
  const { modal, original, read, review } = await prepare(library);
  await modal.getByRole("button", { name: "Back to editing" }).click();
  await modal.getByRole("button", { name: /^New folder/ }).click();
  await expect(modal.getByLabel("Folder name")).toHaveValue(original.title);
  await expect(modal.getByLabel("Parent folder")).toHaveValue(original.parentId);
  await expect(modal.getByLabel("Search context")).toHaveValue("");
  await review.click();
  await modal.getByRole("checkbox", { name: /Move under/ }).uncheck();
  await modal.getByRole("button", { name: "Edit first" }).click();
  await modal.getByRole("button", { name: /^New folder/ }).click();
  await expect(modal.getByLabel("Folder name")).toHaveValue("React");
  await expect(modal.getByLabel("Parent folder")).toHaveValue(original.parentId);
  await expect(modal.getByLabel("Search context")).toHaveValue(/Front End/);
  await expect(modal.getByRole("button", { name: /^Review suggestions/ })).toHaveCount(0);

  await modal.getByLabel("Folder name").fill("UI patterns");
  await modal.getByRole("button", { name: /^Review changes/ }).click();
  expect(await read()).toEqual(original);
  await modal.getByRole("button", { name: "Apply changes" }).click();
  await modal.getByRole("button", { name: "Keep changes" }).click();
  expect(await read()).toEqual({ ...original, title: "UI patterns" });
});

test("a changed bookmark invalidates the suggestions even when folder counts stay the same", async ({
  library,
}) => {
  const { modal, original, read } = await prepare(library);
  await modal.getByRole("button", { name: "Review changes · 3" }).click();
  await expect(modal.getByRole("button", { name: "Apply selected · 3" })).toBeVisible();
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { title: "New evidence in Chrome" }),
    original.children[0]!,
  );
  await modal.getByRole("button", { name: "Apply selected · 3" }).click();
  await expect(modal.getByRole("alert")).toContainText("Reopen Settings");
  expect(await read()).toEqual(original);
  expect(
    await library.evaluate(() => chrome.storage.local.get("bookmarks.folderContexts")),
  ).toEqual({});
  await library.reload();
  await expect(library.getByRole("link", { name: "New evidence in Chrome" })).toBeVisible();
});

test("an empty library explains why there are no suggestions and offers no apply action", async ({
  library,
}) => {
  const modal = await settings(library);
  await modal.getByRole("button", { name: "Review suggestions", exact: true }).click();
  await expect(modal.getByRole("heading", { name: "No clear suggestions yet" })).toBeVisible();
  await expect(modal.getByRole("checkbox")).toHaveCount(0);
  await expect(modal.getByRole("button", { name: /^Review changes/ })).toHaveCount(0);
  await expect(modal.getByRole("button", { name: /^Apply selected/ })).toHaveCount(0);
});
