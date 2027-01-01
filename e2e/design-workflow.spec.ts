import { expect, test } from "./fixtures";

test("search stands on its own and leaves organization available without resetting the query", async ({
  library,
}) => {
  const search = library.getByRole("searchbox");
  const heading = library.getByRole("heading", { name: "Find bookmarks", exact: true });
  const tools = library.getByRole("button", { name: "Organize your library" });
  const names = library.getByRole("button", { name: "Review folder names" });
  await expect(names).toBeVisible();
  await search.fill("system design");
  await expect(heading).toBeVisible();
  await expect(names).toBeHidden();
  await expect(search).toBeFocused();
  await tools.click();
  await expect(names).toBeVisible();
  await library.getByRole("button", { name: "My topics" }).click();
  const editor = library.getByRole("dialog", { name: "My topics" });
  await expect(editor).toBeVisible();
  await library.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(search).toHaveValue("system design");
  await search.clear();
  await expect(heading).toBeHidden();
  await expect(names).toBeVisible();
  await search.fill("design pattern");
  await expect(tools).toHaveAttribute("aria-expanded", "false");
});

test("reviewed Chrome folder renames and local topic searches keep both design subjects separate", async ({
  library,
  context,
}) => {
  const id = await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (n) => n.folderType === "other",
    )!;
    const parent = await chrome.bookmarks.create({ parentId: root.id, title: "Software design" });
    for (const [title, topic, link, host] of [
      ["New folder", "System Design", "A guide to load balancing", "systems"],
      ["Misc", "Design Patterns", "Observer in practice", "patterns"],
    ] as const) {
      const folder = await chrome.bookmarks.create({ parentId: parent.id, title });
      for (const [i, label] of [topic + " primer", "Understanding " + topic, link].entries()) {
        await chrome.bookmarks.create({
          parentId: folder.id,
          title: label,
          url: "https://" + host + ".test/guide/" + i,
        });
      }
    }
    return parent.id;
  });
  const tree = () =>
    library.evaluate(
      async (root) =>
        (await chrome.bookmarks.getSubTree(root))[0]!.children!.map(({ id, title, children }) => ({
          id,
          title,
          pages: children!.map(({ id, title, url, parentId }) => ({ id, title, url, parentId })),
        })),
      id,
    );
  // Chrome emits separate change events while the library refreshes its snapshot.
  // Start the review only once all six fixture pages have reached the library.
  await expect(library.getByRole("article")).toHaveCount(6);
  const original = await tree();
  const native = await context.newPage();
  await native.goto("chrome://bookmarks/?id=" + id);
  const row = (name: string) => native.getByRole("row", { name, exact: true });
  await expect(row("New folder")).toBeVisible();
  await expect(row("Misc")).toBeVisible();
  await library.bringToFront();
  await library.getByRole("button", { name: "Review folder names" }).click();
  const dialog = library.getByRole("dialog");
  for (const name of ["System Design", "Design Patterns"]) {
    await expect(
      dialog.getByRole("checkbox", { name: new RegExp("Folder name.*" + name) }),
    ).toBeChecked();
  }
  await dialog.getByRole("button", { name: /^Review changes/ }).click();
  for (const name of ["System Design", "Design Patterns"]) {
    await expect(
      dialog.getByText("Other bookmarks / Software design / " + name, { exact: true }),
    ).toBeVisible();
  }
  expect(await tree()).toEqual(original);
  await dialog.getByRole("button", { name: /Apply selected/ }).click();
  await expect(dialog.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Keep changes" }).click();
  await native.bringToFront();
  await expect(row("System Design")).toBeVisible();
  await expect(row("Design Patterns")).toBeVisible();
  const renamed = original.map((folder, index) => ({
    ...folder,
    title: index === 0 ? "System Design" : "Design Patterns",
  }));
  expect(await tree()).toEqual(renamed);
  await native.close();
  if (await dialog.count()) await library.keyboard.press("Escape");
  await library.getByRole("button", { name: "My topics" }).click();
  await dialog.getByRole("button", { name: "Suggest topics" }).click();
  for (const name of ["System Design", "Design Patterns"]) {
    await dialog.getByRole("checkbox", { name, exact: true }).check();
  }
  await dialog.getByRole("button", { name: "Review changes" }).click();
  await expect(dialog.getByText("6 of 6 bookmarks match your topics")).toBeVisible();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByText("Saved", { exact: true })).toBeVisible();
  await library.reload();
  for (const [query, folder] of [
    ["system design", 0],
    ["system architecture", 0],
    ["design pattern", 1],
  ] as const) {
    await library.getByRole("searchbox").fill('"' + query + '"');
    await expect(library.getByRole("article")).toHaveCount(3);
    for (const page of renamed[folder]!.pages)
      await expect(library.getByRole("link", { name: page.title, exact: true })).toBeVisible();
  }
  expect(await tree()).toEqual(renamed);
});
