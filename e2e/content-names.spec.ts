import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function previewNames(library: Page) {
  const ids = await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (node) => node.folderType === "other",
    )!.id;
    const folder = (title: string, parentId = root) => chrome.bookmarks.create({ parentId, title });
    const save = (parentId: string, title: string, url: string) =>
      chrome.bookmarks.create({ parentId, title, url });

    const developer = await folder("Developer");
    await save(developer.id, "System Design basics", "https://systems.test/basics");
    await save(developer.id, "System Design for search", "https://architecture.test/search");
    await save(developer.id, "Scaling with System Design", "https://scale.test/scaling");

    const learn = await folder("Learn");
    const react = await folder("React", learn.id);
    const vue = await folder("Vue", learn.id);
    const nested = await save(react.id, "React forms", "https://react.dev/learn/forms");
    await save(react.id, "React effects", "https://react.dev/learn/effects");
    await save(vue.id, "Vue components", "https://vuejs.org/guide/components");
    await save(vue.id, "Vue reactivity", "https://vuejs.org/guide/reactivity");
    return { root, developer: developer.id, learn: learn.id, nested: nested.id };
  });
  await expect(library.getByRole("article")).toHaveCount(7);

  // Ignore Chrome's modification timestamps but compare every native ID, position and URL.
  const read = () =>
    library.evaluate(async (root) => {
      const nodes: chrome.bookmarks.BookmarkTreeNode[] = [];
      function visit(node: chrome.bookmarks.BookmarkTreeNode) {
        nodes.push(node);
        node.children?.forEach(visit);
      }
      visit((await chrome.bookmarks.getSubTree(root))[0]!);
      return nodes.map(({ id, parentId, index, title, url }) => ({
        id,
        parentId,
        index,
        title,
        url,
      }));
    }, ids.root);
  const original = await read();
  await library.getByRole("button", { name: "Review folder names" }).click();
  const dialog = library.getByRole("dialog");
  const developer = dialog.getByRole("checkbox", { name: /Folder name.*Developer.*System Design/ });
  const learn = dialog.getByRole("checkbox", { name: /Folder name.*Learn.*Front End/ });
  await expect(developer).not.toBeChecked();
  await expect(learn).not.toBeChecked();

  const selected = dialog.getByRole("checkbox", { checked: true });
  const total = (await selected.count()) + 2;
  await dialog.getByRole("button", { name: "Select all names" }).click();
  await expect(developer).toBeChecked();
  await expect(learn).toBeChecked();
  await expect(selected).toHaveCount(total);
  await dialog.getByRole("button", { name: "Review changes · " + total, exact: true }).click();
  for (const path of [
    "Developer",
    "System Design",
    "Learn",
    "Front End",
    "Learn / React",
    "Front End / React",
    "Learn / Vue",
    "Front End / Vue",
  ]) {
    await expect(dialog.getByText("Other bookmarks / " + path, { exact: true })).toBeVisible();
  }
  expect(await read()).toEqual(original);
  const apply = dialog.getByRole("button", { name: "Apply selected · " + total, exact: true });
  return { ids, read, original, dialog, apply };
}

test("approve two content-based renames in place and undo the whole batch", async ({ library }) => {
  const { ids, read, original, dialog, apply } = await previewNames(library);
  await apply.click();
  const undo = dialog.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  const renamed = original.map((node) => {
    if (node.id === ids.developer) return { ...node, title: "System Design" };
    if (node.id === ids.learn) return { ...node, title: "Front End" };
    return node;
  });
  expect(await read()).toEqual(renamed);
  await undo.click();
  await expect(dialog.getByText("Changes undone")).toBeVisible();
  expect(await read()).toEqual(original);
  await library.reload();
  await expect(library.getByRole("article")).toHaveCount(7);
  expect(await read()).toEqual(original);
});

test("a changed child title invalidates both proposed renames before any writes", async ({
  library,
}) => {
  const { ids, read, original, dialog, apply } = await previewNames(library);
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { title: "Changed in Chrome" }),
    ids.nested,
  );
  await apply.click();
  await expect(dialog.getByRole("alert")).toContainText("Reopen Settings");
  expect(await read()).toEqual(
    original.map((node) =>
      node.id === ids.nested ? { ...node, title: "Changed in Chrome" } : node,
    ),
  );
  expect(
    await library.evaluate(() => chrome.storage.local.get("bookmarks.folderContexts")),
  ).toEqual({});
});

test("previews every selected rename beyond the first 40 and keeps the approved tree after reload", async ({
  library,
}) => {
  const ids = await library.evaluate(async () => {
    const bar = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (n) => n.folderType === "bookmarks-bar",
    )!;
    const ids: string[] = [];
    for (let i = 1; i <= 42; i++) {
      const folder = await chrome.bookmarks.create({
        title: "reading_list_" + i,
        parentId: bar.id,
      });
      ids.push(folder.id);
      await chrome.bookmarks.create({
        parentId: folder.id,
        title: "Page " + i,
        url: "https://reader.test/" + i,
      });
    }
    return ids;
  });
  const titles = () =>
    library.evaluate(async ([first, ...rest]) => {
      if (!first) throw new Error("Expected a nonempty list of folder IDs");
      return (await chrome.bookmarks.get([first, ...rest])).map((node) => node.title);
    }, ids);
  await expect(library.getByRole("article")).toHaveCount(42);
  await library.getByRole("button", { name: "Review folder names" }).click();
  const dialog = library.getByRole("dialog");
  await expect(dialog.getByRole("checkbox")).toHaveCount(40);
  await dialog.getByRole("button", { name: "Review changes · 42" }).click();
  await expect(dialog.getByRole("listitem")).toHaveCount(42);
  await expect(dialog.getByText("Bookmarks bar / Reading List 42", { exact: true })).toBeVisible();
  expect(await titles()).toEqual(ids.map((_, i) => "reading_list_" + (i + 1)));
  await dialog.getByRole("button", { name: "Apply selected · 42" }).click();
  await dialog.getByRole("button", { name: "Keep changes" }).click();
  const after = ids.map((_, i) => "Reading List " + (i + 1));
  expect(await titles()).toEqual(after);
  await library.reload();
  expect(await titles()).toEqual(after);
});
