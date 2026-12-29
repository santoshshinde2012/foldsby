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
  await expect(dialog.getByRole("button", { name: /^Review changes/ })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Apply selected" })).toHaveCount(0);
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  expect(await snapshot(library)).toEqual(before);
});

async function openPhotography(library: Page) {
  const page = await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (folder) => folder.folderType === "other",
    )!;
    const links = await chrome.bookmarks.create({ parentId: root.id, title: "Links" });
    return chrome.bookmarks.create({
      parentId: links.id,
      title: "Aperture and shutter speed",
      url: "https://studio.test/lens/exposure",
    });
  });
  await expect(library.getByRole("link", { name: "Aperture and shutter speed" })).toBeVisible();

  const before = await snapshot(library);
  const dialog = await openCleanup(library);
  await dialog.getByRole("button", { name: "Suggested topics · 1", exact: true }).click();
  await expect(dialog.getByRole("button", { name: /^Smart collections/ })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "One bookmark · 0", exact: true })).toBeVisible();
  await expect(dialog.getByText("Other bookmarks / Links", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Photography", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Apply selected" })).toHaveCount(0);
  await expect(dialog.getByText("Photography, photos", { exact: true })).toBeVisible();
  const choice = dialog.getByRole("checkbox", {
    name: /Search context.*Photography, photos.*Links/,
  });
  await expect(choice).not.toBeChecked();
  const preview = dialog.getByRole("button", { name: /^Review changes/ });
  await expect(preview).toBeDisabled();
  return { dialog, choice, preview, before, page };
}

test("preview a topic without moving the bookmark, go back to edit, then clear the draft", async ({
  library,
}) => {
  const { dialog, choice, preview, before } = await openPhotography(library);
  await choice.check();
  await dialog.getByRole("button", { name: "One bookmark · 0", exact: true }).click();
  await dialog.getByRole("button", { name: "Suggested topics · 1", exact: true }).click();
  await expect(choice).not.toBeChecked();
  await choice.check();
  await preview.click();
  await expect(dialog.getByRole("heading", { name: "Review changes" })).toBeVisible();
  await expect(dialog.getByText("Photography, photos", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Other bookmarks / Links", { exact: true })).toBeVisible();
  expect(await snapshot(library)).toEqual(before);
  await dialog.getByRole("button", { name: "Back to editing" }).click();
  await expect(dialog.getByLabel("Search context")).toHaveValue("Photography, photos");
  await dialog.getByLabel("Search context").fill("Photography, darkroom");
  await dialog.getByRole("button", { name: /^Review changes/ }).click();
  await expect(dialog.getByText("Photography, darkroom", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Back to editing" }).click();
  await expect(dialog.getByLabel("Folder name")).toHaveValue("Links");
  await dialog.getByRole("button", { name: "Clear edits" }).click();
  await expect(dialog.getByLabel("Search context")).toHaveValue("");
  await expect(dialog.getByRole("button", { name: "Review cleanup" })).toBeVisible();
  expect(await snapshot(library)).toEqual(before);
});

test("approved topic keywords are searchable and support Undo without changing Chrome bookmarks", async ({
  library,
}) => {
  const { dialog, choice, preview, before } = await openPhotography(library);
  await choice.check();
  await preview.click();
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  const undo = dialog.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  expect((await snapshot(library)).tree).toEqual(before.tree);
  expect(
    await library.evaluate(() => chrome.storage.session.get("bookmarks.cleanupReceipt")),
  ).toEqual({});

  const other = await library.context().newPage();
  await other.goto(library.url());
  const search = other.getByRole("searchbox");
  const result = other.getByRole("link", { name: "Aperture and shutter speed" });
  await expect(result).toBeVisible();
  await search.fill("zzznomatch");
  await expect(result).toHaveCount(0);
  await search.fill("photos");
  await expect(result).toBeVisible();
  await other.close();
  await library.bringToFront();
  await undo.click();
  await expect(dialog.getByText("Changes undone")).toBeVisible();
  expect((await snapshot(library)).tree).toEqual(before.tree);
  await library.reload();
  await library.getByRole("button", { name: "Settings", exact: true }).click();
  await dialog.getByRole("button", { name: /^Links/ }).click();
  await expect(dialog.getByLabel("Search context")).toHaveValue("");
});

test("changed evidence invalidates a pending topic keyword without writing context", async ({
  library,
}) => {
  const { dialog, choice, preview, page } = await openPhotography(library);
  await choice.check();
  await preview.click();
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { title: "Replaced bookmark title" }),
    page.id,
  );
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Reopen Settings");
  expect(
    await library.evaluate(() => chrome.storage.local.get("bookmarks.folderContexts")),
  ).toEqual({});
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

for (const example of [
  {
    name: "Time management",
    subjects: "Productivity · Time off",
    items: [
      ["Focusbox", "Focus timer for tasks", "https://focusbox.test/"],
      ["Daysoff", "Planning days off", "https://daysoff.test/calendar"],
    ],
  },
  {
    name: "APIs & HTTP",
    subjects: "HTTP · JSON tools",
    items: [
      ["Protocol", "HTTP response headers", "https://protocol.test/http/status"],
      ["Jsonlint", "Welcome", "https://jsonlint.com/"],
    ],
  },
] as const) {
  test(`reviewing ${example.name} preserves native folder and bookmark IDs through Undo`, async ({
    library,
  }) => {
    const root = await library.evaluate(async (items) => {
      const parent = (await chrome.bookmarks.getTree())[0]!.children!.find(
        (f) => f.folderType === "other",
      )!;
      for (const [title, label, url] of items) {
        const folder = await chrome.bookmarks.create({ parentId: parent.id, title });
        await chrome.bookmarks.create({ parentId: folder.id, title: label, url });
      }
      return parent.id;
    }, example.items);
    await library.reload();
    const read = () =>
      library.evaluate(
        async ({ id, name }) => {
          const children = (await chrome.bookmarks.getSubTree(id))[0]!.children!;
          // Chrome exposes each move separately. An empty grouping folder can
          // still exist during Undo, so report the whole intermediate state
          // and let expect.poll wait for every original ID in order.
          const nested = children.length === 1 && children[0]?.title === name;
          return {
            nested,
            ids: (nested ? children[0]!.children! : children).map((node) => ({
              folder: node.id,
              bookmarks: node.children?.map((child) => child.id) ?? [],
            })),
          };
        },
        { id: root, name: example.name },
      );
    const before = await read();
    expect(before.ids).toHaveLength(example.items.length);
    for (const folder of before.ids) expect(folder.bookmarks).toHaveLength(1);
    const dialog = await openCleanup(library);
    await dialog.getByRole("button", { name: /^One bookmark · 1/ }).click();
    await expect(
      dialog.getByText("Other bookmarks / " + example.name, { exact: true }),
    ).toBeVisible();
    await expect(dialog.getByText(example.subjects, { exact: true })).toBeVisible();
    await previewOnly(dialog);
    await dialog.getByRole("checkbox").check();
    expect(await read()).toEqual(before);
    await dialog.getByRole("button", { name: "Apply selected" }).click();
    await expect.poll(read).toEqual({ ...before, nested: true });
    await dialog.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(read).toEqual(before);
  });
}

async function openVisualArts(library: Page) {
  const first = await library.evaluate(async () => {
    const other = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (node) => node.folderType === "other",
    )!;
    async function save(shelf: string, title: string, url: string) {
      const parent = await chrome.bookmarks.create({ parentId: other.id, title: shelf });
      const links = await chrome.bookmarks.create({ parentId: parent.id, title: "Links" });
      return chrome.bookmarks.create({ parentId: links.id, title, url });
    }
    const photo = await save(
      "North",
      "Aperture and shutter speed",
      "https://studio.test/lens/exposure",
    );
    await save("South", "Flowchart diagram with connectors", "https://chart.test/diagram");
    return photo.id;
  });
  await expect(
    library.getByRole("link", { name: "Flowchart diagram with connectors" }),
  ).toBeVisible();
  const before = await snapshot(library);
  const dialog = await openCleanup(library);
  const tab = dialog.getByRole("button", { name: "Smart collections · 1", exact: true });
  // Two identically named leaves cannot share a real destination.
  await dialog.getByRole("button", { name: "Chrome folders · 0" }).click();
  await nativeStep(dialog, "Analysis");
  await expect(dialog.getByText(/No groups meet the safety checks/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Next", exact: true })).toHaveCount(0);
  await tab.click();
  const group = dialog.getByRole("region", { name: "Visual arts" });
  const choice = group.getByRole("checkbox", { name: /Visual arts/ });
  const preview = dialog.getByRole("button", { name: /^Review changes/ });
  await expect(choice).not.toBeChecked();
  await expect(preview).toBeDisabled();
  return { dialog, first, before, tab, group, choice, preview };
}

test("a smart collection previews all visible member terms and adds only local search keywords with Undo", async ({
  library,
}) => {
  await library.setViewportSize({ width: 390, height: 800 });
  const { dialog, before, tab, group, choice, preview } = await openVisualArts(library);
  const north = "Other bookmarks / North / Links";
  const south = "Other bookmarks / South / Links";
  await expect(group.getByRole("checkbox")).toHaveCount(1);
  await expect(group.getByText("Folders · 2")).toBeVisible();
  await expect(group.getByText("collection:Visual arts")).toBeVisible();
  const members = group.getByRole("listitem");
  await expect(members).toHaveCount(2);
  for (const path of [north, south]) {
    const member = members.filter({ hasText: path });
    await expect(member.getByText(path, { exact: true })).toBeVisible();
    await expect(member.getByText(/Search context.*Visual arts/)).toBeVisible();
  }
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await expect(dialog.getByRole("button", { name: "Apply selected" })).toHaveCount(0);

  await choice.check();
  await expect(preview).toHaveText("Review changes · 2");
  const filter = dialog.getByRole("searchbox", { name: "Filter folders" });
  await filter.fill("no match");
  await expect(group).toHaveCount(0);
  await expect(preview).toBeDisabled();
  await filter.fill("North");
  await expect(choice).not.toBeChecked();
  await expect(members).toHaveCount(2);
  await filter.fill("Photography");
  await expect(members).toHaveCount(2);
  await choice.check();

  // Individual topics and smart collections can reference the same IDs.
  await dialog.getByRole("button", { name: /^Suggested topics/ }).click();
  await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await dialog.getByRole("checkbox", { name: /Photography.*North/ }).check();
  await tab.click();
  await expect(choice).not.toBeChecked();
  await choice.check();
  await preview.click();
  await expect(dialog.getByRole("heading", { name: "Review changes" })).toBeVisible();
  const changes = dialog.getByRole("listitem");
  await expect(changes).toHaveCount(2);
  for (const path of [north, south])
    await expect(changes.filter({ hasText: path })).toContainText("Visual arts");
  expect(await snapshot(library)).toEqual(before);

  await dialog.getByRole("button", { name: "Apply changes" }).click();
  const undo = dialog.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  expect((await snapshot(library)).tree).toEqual(before.tree);
  expect(
    await library.evaluate(() => chrome.storage.session.get("bookmarks.cleanupReceipt")),
  ).toEqual({});

  const other = await library.context().newPage();
  await other.goto(library.url());
  const search = other.getByRole("searchbox");
  await search.fill("zzznomatch");
  await expect(other.getByRole("article")).toHaveCount(0);
  await search.fill("Visual arts");
  await expect(other.getByRole("article")).toHaveCount(2);
  await search.fill("collection:Visual");
  await expect(other.getByRole("article")).toHaveCount(0);
  await search.fill("collection:Visual arts");
  await expect(other.getByRole("article")).toHaveCount(2);
  await other.close();
  await library.bringToFront();
  await undo.click();
  await expect(dialog.getByText("Changes undone")).toBeVisible();
  expect((await snapshot(library)).tree).toEqual(before.tree);
  await library.reload();
  await expect(library.getByRole("article")).toHaveCount(2);
  await library.getByRole("searchbox").fill("Visual arts");
  await expect(library.getByRole("article")).toHaveCount(0);
});

test("a stale smart collection cannot apply even the unaffected member's keywords", async ({
  library,
}) => {
  const { dialog, first, choice, preview } = await openVisualArts(library);
  await choice.check();
  await preview.click();
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { title: "A different subject" }),
    first,
  );
  const changed = await snapshot(library);
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Reopen Settings");
  expect(await snapshot(library)).toEqual(changed);
});

async function nativeStep(dialog: Locator, label: string) {
  const steps = dialog.getByRole("list", { name: "Chrome folders" });
  await expect(steps.getByRole("listitem")).toHaveCount(4);
  await expect(steps.locator('[aria-current="step"]')).toContainText(label);
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
}
async function chooseGroups(dialog: Locator) {
  await nativeStep(dialog, "Analysis");
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Next", exact: true }).click();
  await nativeStep(dialog, "Choose groups");
}
async function metric(container: Locator, name: string, value: string) {
  await expect(container.getByText(name, { exact: true }).locator("..").locator("dd")).toHaveText(
    value,
  );
}

async function openChromeFolders(library: Page, crossRoot: boolean) {
  const ids = await library.evaluate(async (cross) => {
    const roots = (await chrome.bookmarks.getTree())[0]!.children!;
    const other = roots.find((node) => node.folderType === "other")!;
    const start = cross ? roots.find((node) => node.folderType === "bookmarks-bar")! : other;
    async function seed(parentId: string, shelf: string, name: string, title: string, url: string) {
      const parent = await chrome.bookmarks.create({ parentId, title: shelf });
      await chrome.bookmarks.create({
        parentId: parent.id,
        title: "Keep " + shelf,
        url: "https://retained.test/" + shelf,
      });
      const leaf = await chrome.bookmarks.create({ parentId: parent.id, title: name });
      const page = await chrome.bookmarks.create({ parentId: leaf.id, title, url });
      return { parent: parent.id, leaf: leaf.id, page: page.id };
    }
    const first = await seed(
      start.id,
      "North",
      "Links",
      "Aperture and shutter speed",
      "https://studio.test/lens/exposure",
    );
    const second = await seed(
      other.id,
      "South",
      "Saved",
      "Flowchart diagram with connectors",
      "https://chart.test/diagram",
    );
    return { first, second, root: other.id, from: start.title };
  }, crossRoot);
  await expect(
    library.getByRole("link", { name: "Flowchart diagram with connectors" }),
  ).toBeVisible();
  const before = await snapshot(library);
  const dialog = await openCleanup(library);
  const tab = dialog.getByRole("button", { name: "Chrome folders · 1", exact: true });
  await expect(tab).toHaveAttribute("aria-pressed", "true");
  await nativeStep(dialog, "Analysis");
  await metric(dialog, "Bookmarks analyzed", "4");
  await metric(dialog, "Folders", "4");
  await metric(dialog, "One-bookmark folders", "2");
  await metric(dialog, "Empty folders", "0");
  await expect(dialog.getByText("Analysis time (ms)")).toBeVisible();
  await expect(dialog.getByText(/More folders with distinct bookmarks/)).toBeVisible();
  await chooseGroups(dialog);
  const group = dialog.getByRole("region", { name: "Visual arts" });
  const choice = group.getByRole("checkbox", { name: /Visual arts/ });
  const preview = dialog.getByRole("button", { name: /^Review changes/ });
  const move = dialog.getByRole("button", { name: "Move selected", exact: true });
  await expect(choice).not.toBeChecked();
  await expect(preview).toBeDisabled();
  await expect(move).toHaveCount(0);
  await metric(group, "Sites", "2");
  await metric(group, "Topics", "2");
  await metric(group, "Between roots", crossRoot ? "1" : "0");
  const paths = async () => {
    const rows = group.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    for (const [source, name, topic] of [
      [ids.from + " / North / Links", "Links", "Photography"],
      ["Other bookmarks / South / Saved", "Saved", "Diagramming"],
    ] as const) {
      const member = rows.filter({ hasText: source });
      await expect(member.getByText(source, { exact: true })).toBeVisible();
      await expect(member.getByText(topic, { exact: true })).toBeVisible();
      await expect(
        member.getByText("Other bookmarks / Visual arts / " + name, { exact: true }),
      ).toBeVisible();
    }
  };
  await paths();
  return { ids, before, dialog, tab, group, choice, preview, move, paths };
}

test("Chrome folders reviews whole moves separately from smart keywords and undoes the real folder", async ({
  library,
}) => {
  await library.setViewportSize({ width: 390, height: 800 });
  const { ids, before, dialog, tab, group, choice, preview, move, paths } = await openChromeFolders(
    library,
    false,
  );
  await expect(group.getByRole("alert")).toHaveCount(0);
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await choice.check();
  const filter = dialog.getByRole("searchbox", { name: "Filter folders" });
  await filter.fill("no match");
  await expect(group).toHaveCount(0);
  await expect(preview).toBeDisabled();
  await filter.fill("Photography");
  await paths();
  await expect(choice).not.toBeChecked();
  await choice.check();
  await dialog.getByRole("button", { name: /^Smart collections/ }).click();
  await expect(group.getByText("collection:Visual arts")).toBeVisible();
  await expect(choice).not.toBeChecked();
  await choice.check();
  await tab.click();
  await chooseGroups(dialog);
  await expect(choice).not.toBeChecked();
  await choice.check();
  await expect(preview).toHaveText("Review changes · 2");
  await preview.click();
  await paths();
  await nativeStep(dialog, "Review");
  await expect(group.getByRole("checkbox")).toHaveCount(0);
  await expect(dialog.getByText(/Only the listed folders will move/)).toBeVisible();
  await metric(dialog, "New folders", "1");
  await metric(dialog, "Folders moving", "2");
  const impact = dialog.getByRole("status").filter({ hasText: "Folders moving" });
  await expect(impact.locator("dd").first()).toContainText(/Before\s*4\s*After\s*5/);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await nativeStep(dialog, "Choose groups");
  await expect(choice).toBeChecked();
  await expect(move).toHaveCount(0);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await chooseGroups(dialog);
  await expect(choice).toBeChecked();
  await preview.click();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await chooseGroups(dialog);
  await expect(choice).not.toBeChecked();
  await expect(preview).toBeDisabled();
  await choice.check();
  await preview.click();
  await paths();
  expect(await snapshot(library)).toEqual(before);
  await move.click();

  const undo = dialog.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  await nativeStep(dialog, "Done");
  await metric(dialog, "New folders", "1");
  await metric(dialog, "Folders moving", "2");
  await dialog.getByRole("button", { name: "Back to editing" }).click();
  await dialog.getByRole("button", { name: "Review cleanup" }).click();
  await nativeStep(dialog, "Done");
  const read = () =>
    library.evaluate(async ({ first, second, root }) => {
      const destination = (await chrome.bookmarks.getChildren(root)).find(
        (f) => f.title === "Visual arts",
      );
      const leaves = await Promise.all(
        [first, second].map(async ({ leaf, page, parent }) => {
          const [folder] = await chrome.bookmarks.get(leaf);
          const [entry] = await chrome.bookmarks.get(page);
          return {
            parent: folder?.parentId === destination?.id ? "collection" : folder?.parentId,
            intact: entry?.parentId === leaf,
            contents: (await chrome.bookmarks.getChildren(parent)).map((f) => f.title),
          };
        }),
      );
      return {
        created: !!destination,
        leaves,
        keywords: await chrome.storage.local.get("bookmarks.folderContexts"),
      };
    }, ids);
  await expect.poll(read).toEqual({
    created: true,
    leaves: [
      { parent: "collection", intact: true, contents: ["Keep North"] },
      { parent: "collection", intact: true, contents: ["Keep South"] },
    ],
    keywords: {},
  });
  await undo.click();
  await expect.poll(read).toEqual({
    created: false,
    leaves: [
      { parent: ids.first.parent, intact: true, contents: ["Keep North", "Links"] },
      { parent: ids.second.parent, intact: true, contents: ["Keep South", "Saved"] },
    ],
    keywords: {},
  });
});

test("a move across Chrome roots warns twice and drops confirmation when the library changes", async ({
  library,
}) => {
  const { ids, dialog, group, choice, preview, move, paths } = await openChromeFolders(
    library,
    true,
  );
  const warning = group.getByRole("alert");
  await expect(warning).toContainText("bookmarks bar");
  await choice.check();
  await preview.click();
  await expect(move).toBeVisible();
  await expect(warning).toContainText("bookmarks bar");
  await paths();
  await library.evaluate(
    (id) => chrome.bookmarks.update(id, { title: "Aperture and shutter speed guide" }),
    ids.first.page,
  );
  const changed = await snapshot(library);
  await expect(move).toHaveCount(0);
  await chooseGroups(dialog);
  await expect(choice).toBeVisible();
  await expect(choice).not.toBeChecked();
  await expect(preview).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  expect(await snapshot(library)).toEqual(changed);
});

test("two Chrome collections span both roots with exact search and ordered Undo", async ({
  library,
}) => {
  const seed = await library.evaluate(async () => {
    const roots = (await chrome.bookmarks.getTree())[0]!.children!;
    const other = roots.find((r) => r.folderType === "other")!,
      bar = roots.find((r) => r.folderType === "bookmarks-bar")!;
    const north = await chrome.bookmarks.create({ parentId: bar.id, title: "Shelf" });
    await chrome.bookmarks.create({
      parentId: north.id,
      title: "Retained",
      url: "https://retained.test/",
    });
    async function add(parentId: string, title: string, caption: string, host: string) {
      const leaf = await chrome.bookmarks.create({ parentId, title });
      const page = await chrome.bookmarks.create({
        parentId: leaf.id,
        title: caption,
        url: "https://" + host + ".test/item",
      });
      return { id: leaf.id, page: page.id };
    }
    const a = await add(north.id, "Links", "Aperture and shutter speed", "camera");
    const b = await add(other.id, "Saved", "Flowchart diagram with connectors", "chart");
    const c = await add(north.id, "Kitchen", "Recipes", "cook");
    const d = await add(other.id, "Misc", "Travel planning", "guide");
    const e = await add(bar.id, "Resources", "Photography tutorials", "lenses");
    return { bar: bar.id, other: other.id, leaves: [a, b, c, d, e] };
  });
  await expect(library.getByRole("link", { name: "Photography tutorials" })).toBeVisible();
  const read = () =>
    library.evaluate(async () => {
      const tree = await chrome.bookmarks.getTree();
      const paths: Record<string, [string | undefined, string, number | undefined]> = {};
      function visit(n: chrome.bookmarks.BookmarkTreeNode) {
        paths[n.id] = [n.parentId, n.title, n.index];
        n.children?.forEach(visit);
      }
      tree.forEach(visit);
      return paths;
    });
  const before = await read();
  const dialog = await openCleanup(library);
  await dialog.getByRole("button", { name: "Chrome folders · 2", exact: true }).click();
  await chooseGroups(dialog);
  const filter = dialog.getByRole("searchbox", { name: "Filter folders" });
  await filter.fill("Photography");
  const checks = dialog.getByRole("checkbox");
  await expect(checks).toHaveCount(1);
  await checks.check();
  await dialog.getByRole("button", { name: "Review changes · 3" }).click();
  await nativeStep(dialog, "Review");
  await metric(dialog, "Folders moving", "3");
  await expect(dialog.getByRole("region", { name: "Home & leisure" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await filter.clear();
  await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(checks).toHaveCount(2);
  await checks.nth(0).check();
  await checks.nth(1).check();
  await dialog.getByRole("button", { name: "Review changes · 5" }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(2);
  expect(await read()).toEqual(before);
  await dialog.getByRole("button", { name: "Move selected", exact: true }).click();
  const undo = dialog.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  const paths = await read();
  expect(Object.keys(paths)).toHaveLength(Object.keys(before).length + 2);
  for (const [i, { id, page }] of seed.leaves.entries()) {
    const arts = [0, 1, 4].includes(i);
    expect(paths[page]).toEqual(before[page]);
    expect(paths[id]![1]).toBe(before[id]![1]);
    expect(paths[paths[id]![0]!]!.slice(0, 2)).toEqual(
      arts ? [seed.bar, "Visual arts"] : [seed.other, "Home & leisure"],
    );
  }
  const other = await library.context().newPage();
  await other.goto(library.url());
  await other.getByRole("searchbox").fill("collection:Visual arts");
  await expect(other.getByRole("article")).toHaveCount(3);
  await other.getByRole("searchbox").fill("collection:Home & leisure");
  await expect(other.getByRole("article")).toHaveCount(2);
  await other.close();
  await library.bringToFront();
  await undo.click();
  await expect.poll(read).toEqual(before);
});

test("Chrome folders compares local topic predictions with the same site-only baseline before choosing groups", async ({
  library,
}) => {
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (item) => item.folderType === "other",
    )!;
    for (const [name, term] of [
      ["North", "rhubarb"],
      ["South", "brassware"],
    ] as const) {
      const parent = await chrome.bookmarks.create({ parentId: root.id, title: name });
      for (let i = 0; i < 3; i++)
        await chrome.bookmarks.create({
          parentId: parent.id,
          title: term,
          url: "https://atlas.test/" + name.charCodeAt(0) + "/" + i,
        });
    }
  });
  await expect(library.getByRole("article")).toHaveCount(6);
  const before = await snapshot(library);
  const dialog = await openCleanup(library);
  await dialog.getByRole("button", { name: /^Chrome folders/ }).click();
  await nativeStep(dialog, "Analysis");
  const benchmark = dialog.getByRole("region", { name: "Local benchmark" });
  await expect(benchmark.getByText("100%", { exact: true })).toBeVisible();
  await expect(benchmark.getByText("0%", { exact: true })).toBeVisible();
  for (const [name, hits] of [
    ["Site and topic graph", 2],
    ["Site alone", 0],
  ] as const) {
    const score = benchmark.getByRole("progressbar", { name });
    await expect(score).toHaveAttribute("max", "2");
    await expect(score).toHaveAttribute("value", String(hits));
    await expect(benchmark.getByText(hits + " / 2", { exact: true })).toBeVisible();
  }
  await benchmark.getByText("How it works", { exact: true }).click();
  await expect(benchmark.getByText(/one bookmark per eligible folder/)).toBeVisible();
  expect(await snapshot(library)).toEqual(before);
});

test("benchmark analysis on 1,000 synthetic bookmarks without applying or persisting the review", async ({
  library,
}) => {
  // Ten subjects on each of ten shared hosts. Reopening the review measures
  // the analysis pass separately from fixture setup, rendering and writes.
  await library.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (item) => item.folderType === "other",
    )!;
    const terms = [
      "Pottery",
      "Botany",
      "Ceramics",
      "Running",
      "Baking",
      "Travel",
      "Poetry",
      "Cycling",
      "Swimming",
      "Aviation",
    ];
    for (let site = 0; site < 10; site++) {
      await Promise.all(
        terms.map(async (term, subject) => {
          const folder = await chrome.bookmarks.create({
            parentId: root.id,
            title: term + " shelf " + site,
          });
          for (let i = 0; i < 10; i++) {
            await chrome.bookmarks.create({
              parentId: folder.id,
              title: term + " reference " + i,
              url: "https://catalog" + site + ".test/" + subject + "/" + i,
            });
          }
        }),
      );
    }
  });
  await expect(library.getByRole("article").first()).toBeVisible();
  const before = await snapshot(library);
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const dialog = await openCleanup(library);
    await dialog.getByRole("button", { name: /^Chrome folders/ }).click();
    await metric(dialog, "Bookmarks analyzed", "1,000");
    await metric(dialog, "Folders", "100");
    await expect(dialog.getByRole("progressbar", { name: "Site and topic graph" })).toHaveAttribute(
      "max",
      "100",
    );
    const duration = await dialog
      .getByText("Analysis time (ms)", { exact: true })
      .locator("..")
      .locator("span")
      .last()
      .innerText();
    times.push(Number(duration.replaceAll(",", "")));
    await dialog.getByRole("button", { name: "Back to editing", exact: true }).click();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await expect(dialog).not.toBeVisible();
  }
  expect(await snapshot(library)).toEqual(before);
  // Keep the invariant deterministic even on slower CI runners.
  expect(times.every((ms) => Number.isFinite(ms) && ms >= 0)).toBe(true);
  const median = [...times].sort((a, b) => a - b)[2];
  console.info("Folder analysis (ms)", times, "median", median);
});
