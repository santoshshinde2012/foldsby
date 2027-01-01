import { expect, test } from "./fixtures";

test("one-page brand suggestions start unchecked and apply only after approval", async ({
  library,
}) => {
  const id = await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (node) => node.folderType === "other",
    )!;
    const folder = await chrome.bookmarks.create({ parentId: root.id, title: "ACME" });
    await chrome.bookmarks.create({
      parentId: folder.id,
      title: "Online policies",
      url: "https://www.acmeinsurance.test/",
    });
    return folder.id;
  });
  const snapshot = () =>
    library.evaluate(async (folderId) => (await chrome.bookmarks.getSubTree(folderId))[0]!, id);
  await expect(library.getByRole("link", { name: "Online policies" })).toBeVisible();
  const before = await snapshot();
  await library.getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = library.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("button", { name: "Review suggestions · 2" }).click();
  const name = dialog.getByRole("checkbox", { name: /Folder name.*ACME Insurance/ });
  const keywords = dialog.getByRole("checkbox", { name: /Add keywords.*coverage/ });
  await expect(name).not.toBeChecked();
  await expect(keywords).not.toBeChecked();
  await expect(dialog.getByRole("button", { name: "Review changes · 0" })).toBeDisabled();
  await name.check();
  await expect(keywords).not.toBeChecked();
  await keywords.check();
  await dialog.getByRole("button", { name: "Review changes · 2" }).click();
  await expect(dialog.getByText("Other bookmarks / ACME Insurance", { exact: true })).toBeVisible();
  expect(await snapshot()).toEqual(before);
  await dialog.getByRole("button", { name: "Apply selected · 2" }).click();
  await expect(dialog.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  expect(await snapshot()).toMatchObject({
    id,
    parentId: before.parentId,
    title: "ACME Insurance",
    children: before.children,
  });
  await expect(dialog.getByText(/insurance, coverage/)).toBeVisible();
  await dialog.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(dialog.getByText("Changes undone")).toBeVisible();
  expect(await snapshot()).toMatchObject({
    id,
    parentId: before.parentId,
    title: "ACME",
    children: before.children,
  });
  await library.reload();
  await library.getByRole("button", { name: "Settings", exact: true }).click();
  await dialog.getByRole("button", { name: /^ACME/ }).click();
  await expect(dialog.getByLabel("Search context")).toHaveValue("");
});
