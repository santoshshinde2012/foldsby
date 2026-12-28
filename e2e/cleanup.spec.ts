import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function openCleanup(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("button", { name: "Review cleanup" }).click();
  await expect(dialog.getByRole("heading", { name: "Folder cleanup" })).toBeVisible();
  return dialog;
}

function snapshot(page: Page) {
  return page.evaluate(async () => ({
    tree: await chrome.bookmarks.getTree(),
    local: await chrome.storage.local.get(null),
  }));
}

async function previewOnly(dialog: Locator) {
  await expect(dialog.getByRole("button", { name: "Apply selected" })).toBeDisabled();
  if (await dialog.getByRole("checkbox").count())
    await expect(dialog.getByRole("checkbox").first()).toBeVisible();
}

test("review similar, single-bookmark and empty folders without changing Chrome or local storage", async ({
  library,
}) => {
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (folder) => folder.folderType === "other",
    )!;
    const folder = async (title: string, parentId = root.id) =>
      (await chrome.bookmarks.create({ parentId, title })).id;
    const page = (parentId: string, title: string, url: string) =>
      chrome.bookmarks.create({ parentId, title, url });
    await folder("Inbox");
    await folder("Only child", await folder("Projects"));
    await folder("Old notes");
    await page(await folder("Docs"), "React effects", "https://react.dev/learn/effects");
    const docs = await folder("Documentation");
    await page(docs, "React forms", "https://react.dev/learn/forms");
    await page(docs, "React state", "https://react.dev/learn/state");
    await page(await folder("Unsplash"), "Dunes", "https://unsplash.com/photos/dunes");
    await page(await folder("Pexels"), "Mountain lake", "https://pexels.com/photo/lake");
  });
  await expect(library.getByRole("link", { name: "Mountain lake" })).toBeVisible();
  const before = await snapshot(library);
  const dialog = await openCleanup(library);
  const paths = dialog.locator("bdi");
  await expect(
    dialog.getByRole("button", { name: /^Similar folders · 1/, pressed: true }),
  ).toBeVisible();
  await expect(paths).toHaveText(["Other bookmarks / Docs", "Other bookmarks / Documentation"]);
  await expect(dialog.locator("bdi + span")).toHaveText(["1"]);
  await expect(dialog.getByText("These folders have equivalent names.")).toBeVisible();
  await previewOnly(dialog);

  await dialog.getByRole("button", { name: /^One bookmark · 1/ }).click();
  await expect(paths).toHaveText([
    "Other bookmarks / Unsplash",
    "Other bookmarks / Pexels",
    "Other bookmarks / Stock photos",
  ]);
  await expect(dialog.locator("bdi + span")).toHaveText(["1", "1"]);
  await expect(dialog.getByText("Consider combining in a new folder")).toBeVisible();
  await previewOnly(dialog);

  await dialog.getByRole("button", { name: /^Empty folders · 1/ }).click();
  await expect(paths).toHaveText(["Other bookmarks / Old notes"]);
  await previewOnly(dialog);
  await dialog.getByRole("button", { name: "Back to editing" }).click();
  await expect(dialog.getByRole("button", { name: "Review cleanup" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Review changes/ })).toHaveCount(0);
  expect(await snapshot(library)).toEqual(before);
});

test("default to the first nonempty group and filter a longer review without changing its contents", async ({
  library,
}) => {
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (folder) => folder.folderType === "other",
    )!;
    for (let i = 1; i <= 9; i++)
      await chrome.bookmarks.create({ parentId: root.id, title: "Shelf " + i });
  });
  await library.reload();
  const dialog = await openCleanup(library);
  const paths = dialog.locator("bdi");
  await expect(
    dialog.getByRole("button", { name: /^Empty folders · 9/, pressed: true }),
  ).toBeVisible();
  await expect(paths).toHaveCount(9);
  const filter = dialog.getByRole("searchbox", { name: "Filter folders" });
  await filter.fill("shelf 7");
  await expect(paths).toHaveText(["Other bookmarks / Shelf 7"]);
  await filter.fill("absent");
  await expect(paths).toHaveCount(0);
  await expect(dialog.getByText("No matching folders")).toBeVisible();
  await filter.clear();
  await expect(paths).toHaveCount(9);
  await dialog.getByRole("button", { name: /^Similar folders/ }).click();
  await expect(dialog.getByText("No suggestions in this group.")).toBeVisible();
  await previewOnly(dialog);
});

test("saved destination keywords explain a one-bookmark suggestion without changing the library", async ({
  library,
}) => {
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (folder) => folder.folderType === "other",
    )!;
    await chrome.bookmarks.create({ parentId: root.id, title: "Reference shelf" });
    const links = await chrome.bookmarks.create({ parentId: root.id, title: "Links" });
    await chrome.bookmarks.create({
      parentId: links.id,
      title: "Container orchestration basics",
      url: "https://example.test/guides/kubernetes/intro",
    });
  });
  await expect(library.getByRole("link", { name: "Container orchestration basics" })).toBeVisible();

  // The empty destination has no matching name or saved pages. Only its keywords change.
  const editor = await openCleanup(library);
  await expect(editor.getByRole("button", { name: /^One bookmark · 0/ })).toBeVisible();
  await editor.getByRole("button", { name: "Back to editing" }).click();
  await editor.getByRole("button", { name: /^Reference shelf/ }).click();
  await editor.getByLabel("Search context").fill("kubernetes, orchestration");
  await editor.getByRole("button", { name: /^Review changes/ }).click();
  await editor.getByRole("button", { name: "Apply changes" }).click();
  await editor.getByRole("button", { name: "Keep changes" }).click();

  await library.reload();
  await expect(library.getByRole("link", { name: "Container orchestration basics" })).toBeVisible();
  const before = await snapshot(library);
  const dialog = await openCleanup(library);
  await dialog.getByRole("button", { name: /^One bookmark · 1/ }).click();
  const suggestion = dialog.getByRole("listitem").filter({ hasText: "Other bookmarks / Links" });
  await expect(suggestion.locator("bdi")).toHaveText([
    "Other bookmarks / Links",
    "Other bookmarks / Reference shelf",
  ]);
  for (const label of ["Page title", "URL path", "Search keywords"]) {
    await expect(suggestion.getByText(label, { exact: true })).toBeVisible();
  }
  await previewOnly(dialog);
  await dialog.getByRole("button", { name: "Back to editing" }).click();
  expect(await snapshot(library)).toEqual(before);
});

test("open empty folders before a topic review that only needs more evidence", async ({
  library,
}) => {
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (folder) => folder.folderType === "other",
    )!;
    await chrome.bookmarks.create({ parentId: root.id, title: "Old notes" });
    const links = await chrome.bookmarks.create({ parentId: root.id, title: "Links" });
    await chrome.bookmarks.create({
      parentId: links.id,
      title: "Welcome home",
      url: "https://studio.test/one",
    });
  });
  await expect(library.getByRole("link", { name: "Welcome home" })).toBeVisible();

  const before = await snapshot(library);
  const dialog = await openCleanup(library);
  await expect(
    dialog.getByRole("button", { name: "Empty folders · 1", exact: true, pressed: true }),
  ).toBeVisible();
  await expect(dialog.getByText("Other bookmarks / Old notes", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Suggested topics · 0", exact: true }).click();
  const row = dialog.getByRole("listitem").filter({ hasText: "Other bookmarks / Links" });
  await expect(row.getByText("Needs more evidence", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Apply selected" })).toHaveCount(0);
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  expect(await snapshot(library)).toEqual(before);
});

test("preview Photography for a lone bookmark without proposing a move", async ({ library }) => {
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (folder) => folder.folderType === "other",
    )!;
    const links = await chrome.bookmarks.create({ parentId: root.id, title: "Links" });
    await chrome.bookmarks.create({
      parentId: links.id,
      title: "Aperture and shutter speed",
      url: "https://studio.test/lens/exposure",
    });
  });
  await expect(library.getByRole("link", { name: "Aperture and shutter speed" })).toBeVisible();

  const before = await snapshot(library);
  const dialog = await openCleanup(library);
  await dialog.getByRole("button", { name: "Suggested topics · 1", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "One bookmark · 0", exact: true })).toBeVisible();
  await expect(dialog.getByText("Other bookmarks / Links", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Photography", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Apply selected" })).toHaveCount(0);
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Back to editing" }).click();
  expect(await snapshot(library)).toEqual(before);
});

test("approval covers only checked visible rows and is reset when the filter changes", async ({
  library,
}) => {
  await library.evaluate(async () => {
    const other = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (f) => f.folderType === "other",
    )!;
    for (let i = 1; i <= 9; i++)
      await chrome.bookmarks.create({ parentId: other.id, title: "Shelf " + i });
  });
  await library.reload();
  const dialog = await openCleanup(library);
  await dialog.getByRole("button", { name: /^Empty folders/ }).click();
  const filter = dialog.getByRole("searchbox", { name: "Filter folders" });
  const apply = dialog.getByRole("button", { name: "Apply selected" });
  await expect(apply).toBeDisabled();
  await dialog.getByRole("button", { name: "Select visible" }).click();
  await apply.click();
  await expect(dialog.getByRole("alert")).toContainText("empty folders");
  await filter.fill("Shelf 7");
  await expect(apply).toBeDisabled();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  const choice = dialog.getByRole("checkbox", { name: /Shelf 7/ });
  await choice.check();
  await apply.click();
  await choice.uncheck();
  await expect(apply).toBeDisabled();
  await choice.check();
  await expect(dialog.locator("summary")).toContainText("Folders to remove · 1");
  await apply.click();
  await dialog.getByRole("button", { name: "Confirm empty folder removal" }).click();
  const shelfNames = () =>
    library.evaluate(async () =>
      (await chrome.bookmarks.search("Shelf")).map((f) => f.title).sort(),
    );
  const left = [
    "Shelf 1",
    "Shelf 2",
    "Shelf 3",
    "Shelf 4",
    "Shelf 5",
    "Shelf 6",
    "Shelf 8",
    "Shelf 9",
  ];
  await expect.poll(shelfNames).toEqual(left);
  await dialog.getByRole("button", { name: "Keep changes" }).click();
  await expect(dialog.getByRole("button", { name: /Empty folders · 8/ })).toBeVisible();
  await expect.poll(shelfNames).toEqual(left);
});

test("merging same-named folders and grouping related folders both round-trip through Undo", async ({
  library,
}) => {
  const root = await library.evaluate(async () => {
    const other = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (f) => f.folderType === "other",
    )!;
    for (const [title, links] of [
      ["Docs", ["https://react.dev/learn/effects"]],
      ["Docs", ["https://react.dev/learn/forms", "https://react.dev/learn/state"]],
      ["Unsplash", ["https://unsplash.com/photos/dunes"]],
      ["Pexels", ["https://pexels.com/photo/lake"]],
    ] as const) {
      const folder = await chrome.bookmarks.create({ parentId: other.id, title });
      for (const url of links)
        await chrome.bookmarks.create({ parentId: folder.id, title: new URL(url).pathname, url });
    }
    return other.id;
  });
  await library.reload();
  const tree = () =>
    library.evaluate(async (id) => {
      function shape(node: chrome.bookmarks.BookmarkTreeNode): unknown {
        return node.url ?? [node.title, node.children?.map(shape)];
      }
      return (await chrome.bookmarks.getSubTree(id))[0]!.children!.map(shape);
    }, root);
  const docsIds = () =>
    library.evaluate(
      async (id) =>
        (await chrome.bookmarks.getChildren(id))
          .filter((folder) => folder.title === "Docs")
          .map((folder) => folder.id),
      root,
    );
  const originals = await docsIds();
  const before = await tree();
  const dialog = await openCleanup(library);
  await dialog.getByRole("button", { name: /^Similar folders · 1/ }).click();
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Apply selected" }).click();
  await dialog.getByRole("button", { name: "Confirm empty folder removal" }).click();
  await expect
    .poll(tree)
    .toEqual([
      [
        "Docs",
        [
          "https://react.dev/learn/forms",
          "https://react.dev/learn/state",
          "https://react.dev/learn/effects",
        ],
      ],
      ...before.slice(2),
    ]);
  await dialog.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(tree).toEqual(before);
  // Undo recreates the removed folder with a new Chrome ID. The native
  // titles and URLs can match before the library has loaded that ID.
  const restored = (await docsIds()).find((id) => !originals.includes(id));
  expect(restored).toBeDefined();
  await expect(library.locator(`select option[value="${restored}"]`)).toBeAttached();
  await expect(dialog.getByRole("button", { name: /^Similar folders · 1/ })).toBeVisible();
  await dialog.getByRole("button", { name: /^One bookmark · 1/ }).click();
  await dialog.getByRole("checkbox", { name: /Unsplash.*Pexels/ }).check();
  await dialog.getByRole("button", { name: "Apply selected" }).click();
  await expect(dialog.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect.poll(tree).toEqual([...before.slice(0, 2), ["Stock photos", before.slice(2)]]);
  await dialog.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(tree).toEqual(before);
});

test("homepages can form a collection while a hosting hint stays read-only", async ({
  library,
}) => {
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (f) => f.folderType === "other",
    )!;
    for (const [title, url] of [
      ["Marigold", "https://marigold.test/"],
      ["Sunflower", "https://sunflower.test/"],
      ["Orchard", "https://orchard.firebaseapp.com/"],
    ] as const) {
      const folder = await chrome.bookmarks.create({ parentId: root.id, title });
      await chrome.bookmarks.create({ parentId: folder.id, url, title });
    }
  });
  await expect(library.getByRole("link", { name: "Orchard", exact: true })).toBeVisible();
  const before = await snapshot(library);
  const dialog = await openCleanup(library);
  await dialog.getByRole("button", { name: "One bookmark · 1", exact: true }).click();
  await expect(dialog.getByText("Other bookmarks / Site shortcuts", { exact: true })).toBeVisible();
  await expect(
    dialog.getByText("Each folder is named after a site and holds only its homepage."),
  ).toBeVisible();
  await previewOnly(dialog);
  await dialog.getByRole("button", { name: "Suggested topics · 1", exact: true }).click();
  await expect(dialog.getByText("Hosted apps", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  expect(await snapshot(library)).toEqual(before);
});

test("reviewing complementary sites preserves native folder and bookmark IDs through Undo", async ({
  library,
}) => {
  const root = await library.evaluate(async () => {
    const parent = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (f) => f.folderType === "other",
    )!;
    for (const [title, label, url] of [
      ["Focusbox", "Focus timer for tasks", "https://focusbox.test/"],
      ["Daysoff", "Planning days off", "https://daysoff.test/calendar"],
    ] as const) {
      const folder = await chrome.bookmarks.create({ parentId: parent.id, title });
      await chrome.bookmarks.create({ parentId: folder.id, title: label, url });
    }
    return parent.id;
  });
  await library.reload();
  const read = () =>
    library.evaluate(async (id) => {
      const children = (await chrome.bookmarks.getSubTree(id))[0]!.children!;
      const nested = children[0]?.title === "Time management";
      return {
        nested,
        ids: (nested ? children[0]!.children! : children).map((node) => [
          node.id,
          node.children![0]!.id,
        ]),
      };
    }, root);
  const before = await read();
  const dialog = await openCleanup(library);
  await dialog.getByRole("button", { name: /^One bookmark · 1/ }).click();
  await expect(
    dialog.getByText("Other bookmarks / Time management", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText("Productivity · Time off", { exact: true })).toBeVisible();
  await previewOnly(dialog);
  await dialog.getByRole("checkbox").check();
  expect(await read()).toEqual(before);
  await dialog.getByRole("button", { name: "Apply selected" }).click();
  await expect.poll(read).toEqual({ ...before, nested: true });
  await dialog.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(read).toEqual(before);
});
