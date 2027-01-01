import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function prepare(page: Page) {
  await page.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (n) => n.folderType === "other",
    )!;
    const folder = (title: string, parentId = root.id) =>
      chrome.bookmarks.create({ title, parentId });
    const save = (title: string, parentId: string, key: string) =>
      chrome.bookmarks.create({ parentId, title, url: "https://workshop.test/" + key });
    const design = await folder("Design");
    const loose = await folder("Misc");
    const resources = await folder("Summer camp");
    const child = await folder("Weekend", resources.id);
    await save("Calligraphy basics", loose.id, "basics");
    await save("Brushwork masterclass", loose.id, "class");
    await save("Desk layout", design.id, "desk");
    await save("Practice schedule", child.id, "schedule");
    await save("Paper sizes", root.id, "paper");
    await save("Unrelated page", root.id, "other");
  });
  await expect(page.getByRole("link", { name: "Desk layout" })).toBeVisible();
  const original = await tree(page);
  await page.getByRole("button", { name: "My topics" }).click();
  const dialog = page.getByRole("dialog");
  async function create(name: string, aliases: string, parent?: string) {
    await dialog.getByLabel("Topic name").fill(name);
    await dialog.getByLabel("Aliases").fill(aliases);
    if (parent) await dialog.getByLabel("Broader topic").selectOption(parent);
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog.getByText("Saved", { exact: true })).toBeVisible();
  }
  await create("Design", "Creative arts");
  await dialog.getByRole("button", { name: "New topic" }).click();
  await dialog.getByLabel("Topic name").fill("Creative arts");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByRole("alert")).toContainText("unique");
  await create("Lettering", "Calligraphy, Brushwork", "Design");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("3 of 6 bookmarks match your topics")).toBeVisible();
  return original;
}
function tree(page: Page) {
  return page.evaluate(async () =>
    (await chrome.bookmarks.getTree())[0]!.children!.find((n) => n.folderType === "other"),
  );
}

test("review existing folders through the user's hierarchy without touching Chrome", async ({
  library,
}) => {
  const before = await prepare(library);
  await library.getByRole("button", { name: "Review folder names" }).click();
  const dialog = library.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Folder suggestions" })).toBeVisible();
  const group = dialog.getByRole("group", { name: /Misc/ });
  const name = group.getByRole("checkbox", { name: /Folder name.*Lettering/ });
  const move = group.getByRole("checkbox", { name: /Move under.*Design/ });
  await expect(name).not.toBeChecked();
  await expect(move).not.toBeChecked();
  await name.check();
  await move.check();
  await dialog.locator("summary").click();
  await expect(
    dialog.getByText("Other bookmarks / Design / Lettering", { exact: true }),
  ).toBeVisible();
  await library.keyboard.press("Escape");
  await library.getByRole("button", { name: "Group folders" }).click();
  await expect(dialog.getByRole("button", { name: /Chrome folders/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await library.keyboard.press("Escape");
  expect(await tree(library)).toEqual(before);
});

test("folder and link assignments feed offline search, survive reload, and never move native bookmarks", async ({
  library,
}) => {
  const before = await prepare(library);
  const dialog = library.getByRole("dialog");
  const search = library.getByRole("searchbox");
  const row = library.getByRole("article", { name: "Paper sizes" });
  await row.getByRole("button", { name: /Bookmark context/ }).click();
  await dialog.getByLabel("Add a topic").selectOption("Lettering");
  await expect(dialog.getByRole("textbox", { name: "Tags" })).toHaveValue("Lettering");
  await expect(dialog.getByText("Lettering · Design", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(row).toContainText("Lettering");
  await library.getByRole("button", { name: "Settings", exact: true }).click();
  await dialog.getByRole("button", { name: /^Summer camp/ }).click();
  await dialog.getByLabel("Add a topic").selectOption("Lettering");
  await expect(dialog.getByLabel("Search context")).toHaveValue("Lettering");
  await dialog.getByRole("button", { name: /Review changes/ }).click();
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  await dialog.getByRole("button", { name: "Keep changes" }).click();
  await library.reload();
  await expect(library.getByText("5 of 6 bookmarks match your topics")).toBeVisible();
  await search.fill('"creative arts"');
  await expect(library.getByRole("article")).toHaveCount(5);
  await search.fill("brushwork");
  await expect(library.getByRole("article")).toHaveCount(4);
  await expect(library.getByRole("link", { name: "Desk layout" })).toHaveCount(0);
  await expect(library.getByRole("link", { name: "Practice schedule" })).toBeVisible();
  await expect(row).toBeVisible();
  await library.setViewportSize({ width: 360, height: 730 });
  await library.getByRole("button", { name: "Organize your library" }).click();
  await library.getByRole("button", { name: "My topics" }).click();
  await dialog.getByRole("button", { name: /^Lettering/ }).click();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await dialog.getByRole("button", { name: "Delete for good" }).click();
  await expect(dialog.getByRole("button", { name: /^Lettering/ })).toHaveCount(0);
  await library.keyboard.press("Escape");
  await expect(library.getByRole("article")).toHaveCount(1);
  await search.fill("lettering");
  await expect(row).toBeVisible();
  await expect(library.getByRole("link", { name: "Practice schedule" })).toBeVisible();
  expect(
    await library.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
  expect(await tree(library)).toEqual(before);
});

test("a selected personal rename and parent move preserve native IDs and support Undo", async ({
  library,
}) => {
  const before = await prepare(library);
  const folder = before!.children!.find((f) => f.title === "Misc")!;
  const design = before!.children!.find((f) => f.title === "Design")!;
  const dialog = library.getByRole("dialog");
  await library.getByRole("button", { name: "Review folder names" }).click();
  const group = dialog.getByRole("group", { name: /Misc/ });
  await group.getByRole("checkbox", { name: /Folder name.*Lettering/ }).check();
  await group.getByRole("checkbox", { name: /Move under.*Design/ }).check();
  const read = () =>
    library.evaluate(async (id) => {
      const [f] = await chrome.bookmarks.getSubTree(id);
      return [f!.title, f!.parentId, f!.children!.map((link) => link.id)];
    }, folder.id);
  const ids = folder.children!.map((link) => link.id);
  await dialog.getByRole("button", { name: /^Review changes/ }).click();
  await expect(
    dialog.getByText("Other bookmarks / Design / Lettering", { exact: true }),
  ).toBeVisible();
  expect(await read()).toEqual(["Misc", before!.id, ids]);
  await dialog.getByRole("button", { name: /Apply selected/ }).click();
  await expect(dialog.getByRole("button", { name: "Undo" })).toBeVisible();
  expect(await read()).toEqual(["Lettering", design.id, ids]);
  await dialog.getByRole("button", { name: "Undo" }).click();
  await expect.poll(read).toEqual(["Misc", before!.id, ids]);
});

test("a topic change in another tab invalidates an older personal proposal", async ({
  library,
}) => {
  const before = await prepare(library);
  await library.getByRole("button", { name: "Review folder names" }).click();
  const dialog = library.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /Folder name.*Lettering/ }).check();
  await dialog.getByRole("button", { name: /^Review changes/ }).click();
  await expect(dialog.getByRole("button", { name: /^Apply selected/ })).toBeVisible();
  const other = await library.context().newPage();
  await other.goto(library.url());
  await other.getByRole("button", { name: "My topics" }).click();
  const editor = other.getByRole("dialog");
  await editor.getByRole("button", { name: "Lettering", exact: true }).click();
  await editor.getByLabel("Aliases").fill("Script");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(editor.getByText("Saved", { exact: true })).toBeVisible();
  await other.close();
  await library.bringToFront();
  await dialog.getByRole("button", { name: /Apply selected/ }).click();
  await expect(dialog.getByRole("alert")).toContainText("changed");
  expect(await tree(library)).toEqual(before);
});

async function suggestedTopics(library: Page) {
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (n) => n.folderType === "other",
    )!;
    for (const [title, url] of [
      ["Custom hooks", "https://react.dev/guide"],
      ["Redux tutorial", "https://redux.js.org/tutorials"],
      ["ReactJS and Redux", "https://third.test/guide"],
    ] as const)
      await chrome.bookmarks.create({ parentId: root.id, title, url });
  });
  await expect(library.getByRole("link", { name: "ReactJS and Redux" })).toBeVisible();
  const before = await tree(library);
  await library.getByRole("button", { name: "My topics" }).click();
  const dialog = library.getByRole("dialog");
  const suggest = dialog.getByRole("button", { name: "Suggest topics" });
  await suggest.click();
  await expect(dialog.getByRole("heading", { name: "Suggested topics" })).toBeVisible();
  return { dialog, suggest, before };
}

test("automatic topic review previews the selected hierarchy and only saves after explicit confirmation", async ({
  library,
}) => {
  const { dialog, suggest, before } = await suggestedTopics(library);
  const filter = dialog.getByRole("searchbox", { name: "Filter topics and aliases" });
  const review = dialog.getByRole("button", { name: "Review changes" });
  const react = dialog.getByRole("checkbox", { name: "React", exact: true });
  const redux = dialog.getByRole("checkbox", { name: "Redux", exact: true });
  await expect(review).toBeDisabled();
  await filter.fill("ReactJS");
  await expect(react).toBeVisible();
  await filter.fill("Redux");
  await redux.check();
  await filter.clear();
  await expect(react).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "Frontend", exact: true })).toBeChecked();
  await react.uncheck();
  await expect(redux).not.toBeChecked();
  await redux.check();
  await review.click();
  await expect(dialog.getByText("3 of 3 bookmarks match your topics")).toBeVisible();
  const list = dialog.locator("details").filter({ hasText: "Redux" });
  await list.locator("summary").click();
  await expect(list.getByText("Redux tutorial", { exact: true })).toBeVisible();
  await expect(list.getByText("Custom hooks", { exact: true })).toHaveCount(0);
  await expect(list.getByRole("link")).toHaveCount(0);
  await library.keyboard.press("Escape");
  await expect(react).toBeChecked();
  await dialog.getByRole("button", { name: "Back" }).click();
  await dialog.getByRole("button", { name: "Discard changes" }).click();
  await expect(dialog.getByRole("button", { name: "React", exact: true })).toHaveCount(0);
  expect(await tree(library)).toEqual(before);
  await suggest.click();
  await library.setViewportSize({ width: 360, height: 730 });
  await expect(review).toBeDisabled();
  await redux.check();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await review.click();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByText("Saved", { exact: true })).toBeVisible();
  await library.setViewportSize({ width: 1152, height: 800 });
  await library.reload();
  await expect(library.getByText("3 of 3 bookmarks match your topics")).toBeVisible();
  await library.getByRole("searchbox").fill('"Frontend"');
  await expect(library.getByRole("article")).toHaveCount(3);
  expect(await tree(library)).toEqual(before);
});

test("automatic topic review preserves another tab's saved changes when the preview becomes stale", async ({
  library,
}) => {
  const { dialog, before } = await suggestedTopics(library);
  await dialog.getByRole("button", { name: "Select all" }).click();
  await dialog.getByRole("button", { name: "Review changes" }).click();
  const other = await library.context().newPage();
  await other.goto(library.url());
  await other.getByRole("button", { name: "My topics" }).click();
  await other.getByLabel("Topic name").fill("Personal work");
  await other.getByRole("button", { name: "Save changes" }).click();
  await expect(other.getByText("Saved", { exact: true })).toBeVisible();
  await other.close();
  await library.bringToFront();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Couldn’t save topics");
  await library.reload();
  await library.getByRole("button", { name: "My topics" }).click();
  await expect(dialog.getByRole("button", { name: "Personal work", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "React", exact: true })).toHaveCount(0);
  expect(await tree(library)).toEqual(before);
});
