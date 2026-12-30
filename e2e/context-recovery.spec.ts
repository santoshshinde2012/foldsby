import { expect, test } from "./fixtures";

test("search-only hints retrieve specialist bookmarks offline without changing the tree", async ({
  library,
}) => {
  const rootId = await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (f) => f.folderType === "other",
    )!;
    for (const [title, url] of [
      ["Inspect devices", "chrome://inspect/#devices"],
      ["Orchard API", "https://192.0.2.19/service?token=hidden"],
      ["Orchard - Front End ", "http://203.0.113.7/dashboard"],
      ["Shop-Petal", "https://shoppetal.test/"],
      ["Shop talk", "https://other.test/"],
    ] as const)
      await chrome.bookmarks.create({ title, url, parentId: root.id });
    return root.id;
  });
  const tree = () => library.evaluate((id) => chrome.bookmarks.getSubTree(id), rootId);
  const before = await tree();
  const search = library.getByRole("searchbox");
  for (const [term, title] of [
    ["Chrome diagnostics", "Inspect devices"],
    ["Application programming interface", "Orchard API"],
    ["Web interface", "Orchard - Front End"],
    ["Storefront", "Shop-Petal"],
  ] as const) {
    await search.fill('"' + term + '"');
    await expect(library.getByRole("article")).toHaveCount(1);
    await expect(library.getByRole("article")).toContainText(title);
  }
  await search.fill('"IP address"');
  await expect(library.getByRole("article")).toHaveCount(2);
  await library
    .getByRole("article")
    .filter({ hasText: "Orchard API" })
    .getByRole("button", { name: /Bookmark context/ })
    .click();
  const dialog = library.getByRole("dialog");
  await expect(dialog).toContainText("Application programming interface");
  await expect(dialog.getByRole("textbox", { name: "Tags" })).toHaveValue("");
  await library.keyboard.press("Escape");
  await library.reload();
  await library.getByRole("searchbox").fill('"Web interface"');
  await expect(library.getByRole("article")).toHaveCount(1);
  expect(await tree()).toEqual(before);
});
