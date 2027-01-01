import { expect, test } from "./fixtures";

test("Chrome folder shortcuts open only previews and preserve an active review and search", async ({
  library,
}) => {
  const tree = () => library.evaluate(() => chrome.bookmarks.getTree());
  await library.evaluate(async () => {
    const folder = await chrome.bookmarks.create({ title: "New folder" });
    for (const topic of ["Primer", "Interview", "Guide"])
      await chrome.bookmarks.create({
        title: "System Design " + topic,
        url: "https://example.test/" + topic,
        parentId: folder.id,
      });
  });
  await expect(library.getByRole("article")).toHaveCount(3);
  const before = await tree();
  const base = library.url();
  const launch = (id: string) =>
    library.evaluate(async (hash) => {
      const tab = await chrome.tabs.getCurrent();
      await chrome.tabs.update(tab!.id!, {
        active: true,
        url: location.href.split("#")[0] + "#" + hash,
      });
    }, id);
  const search = library.getByRole("searchbox").first();
  await search.fill("Primer");
  await expect(library.getByRole("article")).toHaveCount(1);
  await launch("review-names");
  const dialog = library.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Folder suggestions" })).toBeVisible();
  await expect(library).toHaveURL(base);
  const rename = dialog.getByRole("checkbox", { name: /Folder name.*System Design/ });
  await rename.uncheck();
  await launch("group-folders");
  await expect(library).toHaveURL(base);
  await expect(rename).not.toBeChecked();
  await library.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(search).toHaveValue("Primer");
  await launch("group-folders");
  await expect(dialog.getByRole("heading", { name: "Folder cleanup" })).toBeVisible();
  await expect(library).toHaveURL(base);
  await library.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(search).toHaveValue("Primer");
  await library.reload();
  await expect(library.getByRole("article")).toHaveCount(3);
  await expect(dialog).toHaveCount(0);
  expect(await tree()).toEqual(before);
});

test("a new library tab consumes an initial review destination exactly once", async ({
  library,
}) => {
  const before = await library.evaluate(() => chrome.bookmarks.getTree());
  const url = library.url();
  const tab = await library.context().newPage();
  await tab.goto(url + "#group-folders");
  await expect(tab.getByRole("heading", { name: "Folder cleanup" })).toBeVisible();
  await expect(tab).toHaveURL(url);
  await tab.keyboard.press("Escape");
  await tab.reload();
  await expect(tab.getByRole("searchbox").first()).toBeVisible();
  await expect(tab.getByRole("dialog")).toHaveCount(0);
  expect(await tab.evaluate(() => chrome.bookmarks.getTree())).toEqual(before);
  await tab.close();
});
