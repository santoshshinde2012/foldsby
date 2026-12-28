import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const check = (page: Page, title: string) =>
  page.getByRole("checkbox", { name: "Select " + title, exact: true });

async function copies(page: Page) {
  const { root, shelf, original, nested } = await page.evaluate(async () => {
    const other = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (node) => node.folderType === "other",
    )!;
    const first = await chrome.bookmarks.create({
      parentId: other.id,
      title: "Original garden map",
      url: "https://garden.test/map",
    });
    const folder = await chrome.bookmarks.create({ parentId: other.id, title: "Gardening" });
    const second = await chrome.bookmarks.create({
      parentId: folder.id,
      title: "Filed garden map",
      url: "https://garden.test/map?utm_source=share",
    });
    return { root: other.id, shelf: folder.id, original: first.id, nested: second.id };
  });
  await expect(page.getByRole("link", { name: "Filed garden map" })).toBeVisible();
  await button(page, "Review duplicates").click();
  const read = () =>
    page.evaluate(
      async ({ root, shelf }) => {
        const nodes = [
          ...(await chrome.bookmarks.getChildren(root)),
          ...(await chrome.bookmarks.getChildren(shelf)),
        ];
        return nodes
          .filter((node) => node.url)
          .map(({ id, parentId, title, url }) => ({ id, parentId, title, url }));
      },
      { root, shelf },
    );
  return { read, original, nested };
}

for (const strategy of ["Keep oldest", "Keep organized copy"]) {
  test(
    strategy + " previews exactly the removal and restores it with Undo",
    async ({ library }) => {
      const { read, original, nested } = await copies(library);
      const before = await read();
      const oldest = strategy === "Keep oldest";
      const keeper = check(library, oldest ? "Original garden map" : "Filed garden map");
      const removal = check(library, oldest ? "Filed garden map" : "Original garden map");
      await button(library, strategy).click();
      await expect(library.getByText("1 selected", { exact: true })).toBeVisible();
      await expect(removal).toBeChecked();
      await expect(keeper).not.toBeChecked();
      expect(await read()).toEqual(before);
      await button(library, "Cancel").click();
      await expect(removal).not.toBeChecked();
      expect(await read()).toEqual(before);

      await button(library, strategy).click();
      await button(library, "Delete for good").click();
      await expect
        .poll(read)
        .toEqual([before.find((node) => node.id === (oldest ? original : nested))]);
      await button(library, "Undo").click();
      const fields = (rows: Awaited<ReturnType<typeof read>>) =>
        rows.map(({ parentId, title, url }) => ({ parentId, title, url }));
      await expect.poll(async () => fields(await read())).toEqual(fields(before));
    },
  );
}

test("a native keeper deletion invalidates the duplicate preview", async ({ library }) => {
  const { read, original, nested } = await copies(library);
  await button(library, "Keep oldest").click();
  await expect(button(library, "Delete for good")).toBeVisible();
  await library.evaluate((id) => chrome.bookmarks.remove(id), original);
  await expect(button(library, "Delete for good")).toHaveCount(0);
  expect((await read()).map((node) => node.id)).toEqual([nested]);
});
