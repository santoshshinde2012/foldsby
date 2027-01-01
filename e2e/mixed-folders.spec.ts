import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function seed(
  library: Page,
  pages: [string, string][] = [
    ["API playground", "https://developers.media.test/a"],
    ["studio/sample: editor", "https://github.com/studio/sample"],
    ["SDK documentation", "https://docs.editor.test/b"],
    ["Unknown page", "https://example.test/user"],
    ["sample/preview: library", "https://gitlab.com/sample/preview"],
    ["Developer dashboard", "https://dev.public.test/console"],
  ],
) {
  const root = await library.evaluate(async (items) => {
    const other = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (n) => n.folderType === "other",
    )!;
    const parent = await chrome.bookmarks.create({ title: "Developer", parentId: other.id });
    for (const [title, url] of items)
      await chrome.bookmarks.create({ title, url, parentId: parent.id });
    return parent.id;
  }, pages);
  await expect(library.getByRole("article")).toHaveCount(pages.length);
  const read = () =>
    library.evaluate(async (id) => {
      const nodes: chrome.bookmarks.BookmarkTreeNode[] = [];
      function visit(n: chrome.bookmarks.BookmarkTreeNode) {
        nodes.push(n);
        n.children?.forEach(visit);
      }
      visit((await chrome.bookmarks.getSubTree(id))[0]!);
      return nodes.map(({ id, title, parentId, index, url }) => ({
        id,
        title,
        parentId,
        index,
        url,
      }));
    }, root);
  return { root, read };
}

async function choose(library: Page) {
  await library.getByRole("button", { name: "Group folders" }).click();
  const dialog = library.getByRole("dialog");
  await dialog.getByRole("button", { name: "Mixed folders · 2" }).click();
  const select = dialog.getByRole("checkbox", { name: /Developer platforms · 3$/ });
  const other = dialog.getByRole("checkbox", { name: /Code repositories · 2$/ });
  await expect(select).not.toBeChecked();
  await expect(other).not.toBeChecked();
  const review = dialog.getByRole("button", { name: /^Review changes/ });
  await expect(review).toBeDisabled();
  await select.check();
  await review.click();
  await expect(dialog.getByText("API playground", { exact: true })).toBeVisible();
  await expect(dialog.getByText("studio/sample: editor", { exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(select).toBeChecked();
  await other.check();
  await review.click();
  return dialog;
}

test("rename a mixed folder, then approve two local groups and undo the moves in original order", async ({
  library,
}) => {
  const { read, root } = await seed(library);
  const before = await read();
  await library.getByRole("button", { name: "Review folder names" }).click();
  const modal = library.getByRole("dialog");
  const rename = modal.getByRole("checkbox", {
    name: /Folder name.*Developer platforms & repositories/,
  });
  await expect(rename).not.toBeChecked();
  await rename.check();
  await modal.getByRole("button", { name: /Review changes/ }).click();
  expect(await read()).toEqual(before);
  await modal.getByRole("button", { name: /Apply selected/ }).click();
  await modal.getByRole("button", { name: "Keep changes" }).click();
  const renamed = await read();
  expect(renamed).toEqual(
    before.map((n) => (n.id === root ? { ...n, title: "Developer platforms & repositories" } : n)),
  );
  const dialog = await choose(library);
  await expect(
    dialog.getByText("Other bookmarks / Developer platforms & repositories / Code repositories", {
      exact: true,
    }),
  ).toBeVisible();
  expect(await read()).toEqual(renamed);
  await dialog.getByRole("button", { name: "Move selected", exact: true }).click();
  const undo = dialog.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  const after = await read();
  expect(after.filter((n) => !!n.url)).toHaveLength(6);
  const folders = after.filter((n) => !n.url && n.id !== root);
  expect(folders).toHaveLength(2);
  for (const n of renamed.filter((n) => n.url)) {
    const dest =
      n.title === "Unknown page"
        ? root
        : folders.find(
            (d) =>
              d.title === (n.title.includes(":") ? "Code repositories" : "Developer platforms"),
          )!.id;
    expect(after.find((x) => x.id === n.id)).toMatchObject({
      parentId: dest,
      url: n.url,
      title: n.title,
    });
  }
  await undo.click();
  await expect.poll(read).toEqual(renamed);
});
test("a stale mixed review never creates a partial group", async ({ library }) => {
  const { read } = await seed(library);
  const dialog = await choose(library);
  const original = await read();
  const first = original.find((b) => b.url)!.id;
  await library.evaluate(async (id) => {
    await chrome.bookmarks.update(id, { title: "Updated elsewhere" });
  }, first);
  // Live changes trigger a full rescan, revoking the old review.
  await expect(dialog.getByRole("checkbox", { name: /Developer platforms · 2$/ })).toBeVisible();
  await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /Review changes/ })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Move selected", exact: true })).toHaveCount(0);
  expect(await read()).toEqual(
    original.map((n) => (n.id === first ? { ...n, title: "Updated elsewhere" } : n)),
  );
});

test("a populated learning branch can be renamed and regrouped without removing empty folders", async ({
  library,
}) => {
  const id = await library.evaluate(async () => {
    const other = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (n) => n.folderType === "other",
    )!;
    const parent = await chrome.bookmarks.create({ title: "Learn", parentId: other.id });
    for (const name of ["Angular", "React", "CSS", "Python", "Empty"]) {
      const child = await chrome.bookmarks.create({ title: name, parentId: parent.id });
      if (name === "Empty") continue;
      for (const n of [1, 2, 3])
        await chrome.bookmarks.create({
          parentId: child.id,
          title: name + " tutorial " + n,
          url: "https://" + name.toLowerCase() + ".test/" + n,
        });
    }
    return parent.id;
  });
  const tree = () =>
    library.evaluate(async (root) => {
      const read = (n: chrome.bookmarks.BookmarkTreeNode): object => ({
        id: n.id,
        title: n.title,
        children: n.children?.map(read),
        url: n.url,
      });
      return read((await chrome.bookmarks.getSubTree(root))[0]!);
    }, id);
  await expect(library.getByRole("article")).toHaveCount(12);
  const original = await tree();
  await library.getByRole("button", { name: "Review folder names" }).click();
  const dialog = library.getByRole("dialog");
  const clear = dialog.getByRole("button", { name: "Deselect all", exact: true });
  const rename = dialog.getByRole("checkbox", { name: /Folder name.*Learn.*Software engineering/ });
  await expect(rename).not.toBeChecked();
  if (await clear.isVisible()) await clear.click();
  await rename.check();
  await dialog.getByRole("button", { name: /^Review changes/ }).click();
  await expect(
    dialog.getByText("Other bookmarks / Software engineering / Empty", { exact: true }),
  ).toBeVisible();
  expect(await tree()).toEqual(original);
  await dialog.getByRole("button", { name: /^Apply selected/ }).click();
  await dialog.getByRole("button", { name: "Keep changes" }).click();
  const renamed = await tree();
  expect(renamed).toEqual({ ...original, title: "Software engineering" });
  await library.getByRole("button", { name: "Group folders" }).click();
  await expect(dialog.getByRole("button", { name: /Similar folders/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const box = dialog.getByRole("checkbox", { name: /Software engineering.*Angular/ });
  await expect(box).not.toBeChecked();
  await box.check();
  await expect(dialog.getByText(/Software engineering.*Frontend/).first()).toBeVisible();
  expect(await tree()).toEqual(renamed);
  await dialog.getByRole("button", { name: "Apply selected", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  const children = await library.evaluate(
    async (root) =>
      (await chrome.bookmarks.getSubTree(root))[0]!.children!.map((n) => [
        n.title,
        n.children!.map((x) => x.title),
      ]),
    id,
  );
  expect(children).toContainEqual(["Empty", []]);
  expect(children).toContainEqual(["Frontend", ["Angular", "React", "CSS"]]);
  await dialog.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(tree).toEqual(renamed);
});

test("preview five Developer placements, move only the reviewed pages and undo in order", async ({
  library,
}) => {
  const { root, read } = await seed(library, [
    ["Inspect with Chrome Developer Tools", "chrome://inspect/#devices"],
    ["export-svg (640×360)", "https://preview.editor-sandbox.test/api/export-svg?private=1"],
    ["Building a JavaScript API - DEV", "https://dev.to/author/js-api"],
    ["Designing software - Engineering Blog", "https://engineering.example.test/blog/software"],
    ["Example (@dev_writer) / X", "https://x.com/dev_writer"],
    ["Untitled", "https://example.test/unrelated"],
  ]);
  const before = await read();
  const pages = before.filter((n) => n.url);
  const groups = [
    { name: "Developer tools & exports", members: pages.slice(0, 2) },
    { name: "Articles & community", members: pages.slice(2, 5) },
  ];
  await library.getByRole("button", { name: "Group folders" }).click();
  const dialog = library.getByRole("dialog");
  const mixed = dialog.getByRole("button", { name: "Mixed folders · 2" });
  const native = dialog.getByRole("button", { name: "Chrome folders · 0" });
  await expect(mixed).toHaveAttribute("aria-pressed", "true");
  await native.click();
  await expect(native).toHaveAttribute("aria-pressed", "true");
  await mixed.click();
  const review = dialog.getByRole("button", { name: /^Review changes/ });
  await expect(review).toBeDisabled();
  for (const { name, members } of groups) {
    const box = dialog.getByRole("checkbox", { name: name + " · " + members.length });
    await expect(box).not.toBeChecked();
    await box.check();
  }
  await review.click();
  for (const { name, members } of groups) {
    const preview = dialog.getByRole("region", { name: "Other bookmarks / Developer / " + name });
    for (const { title } of members)
      await expect(preview.getByText(title, { exact: true })).toBeVisible();
  }
  await expect(dialog.getByText("Untitled", { exact: true })).toHaveCount(0);
  await expect(dialog).not.toContainText("private=1");
  expect(await read()).toEqual(before);
  await dialog.getByRole("button", { name: "Move selected", exact: true }).click();
  const undo = dialog.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  const after = await read();
  expect(after).toHaveLength(before.length + groups.length);
  for (const { name, members } of groups) {
    const folder = after.find((n) => n.title === name && !n.url && n.parentId === root)!;
    expect(after.filter((n) => n.parentId === folder.id)).toEqual(
      members.map((n, index) => ({ ...n, parentId: folder.id, index })),
    );
  }
  expect(after).toContainEqual({ ...pages[5]!, index: 0 });
  await undo.click();
  await expect.poll(read).toEqual(before);
});
