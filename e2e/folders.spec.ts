import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function prepare(page: Page) {
  const ids = await page.evaluate(async () => {
    const root = (await chrome.bookmarks.getTree())[0]!.children!.find(
      (n) => n.folderType === "other",
    )!;
    const folder = (title: string, parentId = root.id) =>
      chrome.bookmarks.create({ parentId, title });
    const projects = await folder("Projects");
    const trip = await folder("road_trips");
    const branch = await folder("Guides", trip.id);
    const one = await chrome.bookmarks.create({
      parentId: branch.id,
      url: "https://field.test/alps",
      title: "Alpine trail",
    });
    await chrome.bookmarks.create({
      parentId: projects.id,
      url: "https://books.test/lake",
      title: "Lake trip",
    });
    return { projects: projects.id, trip: trip.id, root: root.id, one: one.id, branch: branch.id };
  });
  await expect(page.getByRole("link", { name: "Alpine trail" })).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "Settings" });
  await modal.getByRole("button", { name: /^road_trips/ }).click();
  return { modal, ...ids };
}

test("preview, apply, search inherited terms, and undo a real subtree move without changing bookmark IDs", async ({
  library,
}) => {
  const { modal, trip, branch, projects, one, root } = await prepare(library);
  const read = () =>
    library.evaluate(
      async (ids) =>
        (await chrome.bookmarks.get(ids as [string, ...string[]])).map(
          ({ id, title, parentId }) => ({
            id,
            title,
            parentId,
          }),
        ),
      [trip, branch, one],
    );
  await modal.getByLabel("Folder name").fill("Summer");
  await modal.getByLabel("Parent folder").selectOption(projects);
  await modal.getByLabel("Search context").fill("Orion backpacking");
  await modal.getByRole("button", { name: /Review changes/ }).click();
  await expect(
    modal.getByText("Other bookmarks / Projects / Summer / Guides", { exact: true }),
  ).toBeVisible();
  expect((await read())[0]).toMatchObject({ title: "road_trips", parentId: root });
  await modal.getByRole("button", { name: "Apply changes" }).click();
  await expect(modal.getByRole("button", { name: "Undo" })).toBeVisible();
  expect(await read()).toEqual([
    { id: trip, title: "Summer", parentId: projects },
    { id: branch, title: "Guides", parentId: trip },
    { id: one, title: "Alpine trail", parentId: branch },
  ]);
  const record = await library.evaluate(
    async () =>
      (await chrome.storage.local.get("bookmarks.folderContexts"))["bookmarks.folderContexts"],
  );
  expect(record).toMatchObject({ version: 1, ciphertext: expect.any(String) });
  expect(JSON.stringify(record)).not.toContain("Orion");
  const other = await library.context().newPage();
  await other.goto(library.url());
  const search = other.getByRole("searchbox");
  await search.fill("Orion trail");
  await expect(other.getByRole("link", { name: "Alpine trail" })).toBeVisible();
  await expect(other.getByRole("link", { name: "Lake trip" })).toHaveCount(0);
  await other.close();
  await library.bringToFront();
  await modal.getByRole("button", { name: "Undo" }).click();
  await expect(modal.getByText("Changes undone")).toBeVisible();
  expect((await read())[0]).toMatchObject({ title: "road_trips", parentId: root });
  await library.reload();
  await library.getByRole("searchbox").fill("Orion");
  await expect(library.getByRole("article")).toHaveCount(0);
});

test("bulk formatting respects the filter and catches conflicting names before approval", async ({
  library,
}) => {
  const { modal, trip, branch } = await prepare(library);
  await modal.getByLabel("Folder name").fill("Projects");
  await expect(modal.getByRole("alert")).toContainText("share a name");
  await expect(modal.getByRole("button", { name: /Review changes/ })).toBeDisabled();
  await modal.getByRole("button", { name: "Clear edits" }).click();
  await modal.getByLabel("Filter folders").fill("road_trips");
  await modal.getByLabel("Bulk rename").selectOption("case");
  await expect(modal.getByLabel("Folder name")).toHaveValue("Road Trips");
  await modal.getByRole("button", { name: /Review changes/ }).click();
  await modal.getByRole("button", { name: "Apply changes" }).click();
  await modal.getByRole("button", { name: "Keep changes" }).click();
  const names = await library.evaluate(
    async (ids) => (await chrome.bookmarks.get(ids as [string, ...string[]])).map((n) => n.title),
    [trip, branch],
  );
  expect(names).toEqual(["Road Trips", "Guides"]);
});

test("discard and stale review never overwrite a folder renamed in Chrome", async ({ library }) => {
  const { modal, trip } = await prepare(library);
  await modal.getByLabel("Folder name").fill("My trips");
  await library.keyboard.press("Escape");
  await modal.getByRole("button", { name: "Discard changes", exact: true }).click();
  await library.getByRole("button", { name: "Settings", exact: true }).click();
  await modal.getByRole("button", { name: /^road_trips/ }).click();
  await modal.getByLabel("Folder name").fill("Summer");
  await modal.getByRole("button", { name: /Review changes/ }).click();
  await library.evaluate((id) => chrome.bookmarks.update(id, { title: "Changed elsewhere" }), trip);
  await modal.getByRole("button", { name: "Apply changes" }).click();
  await expect(modal.getByRole("alert")).toBeVisible();
  expect(
    await library.evaluate(async (id) => (await chrome.bookmarks.get(id))[0]!.title, trip),
  ).toBe("Changed elsewhere");
});

test("a context change in another tab rolls back the stale batch without losing the newer keywords", async ({
  library,
}) => {
  const { modal, trip } = await prepare(library);
  await modal.getByLabel("Folder name").fill("Wrong name");
  await modal.getByLabel("Search context").fill("stale context");
  await modal.getByRole("button", { name: /Review changes/ }).click();

  const other = await library.context().newPage();
  await other.goto(library.url());
  await other.getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = other.getByRole("dialog");
  await dialog.getByRole("button", { name: /^road_trips/ }).click();
  await dialog.getByLabel("Search context").fill("fresh context");
  await dialog.getByRole("button", { name: /Review changes/ }).click();
  await dialog.getByRole("button", { name: "Apply changes" }).click();
  await dialog.getByRole("button", { name: "Keep changes" }).click();
  await other.close();

  await library.bringToFront();
  await modal.getByRole("button", { name: "Apply changes" }).click();
  await expect(modal.getByRole("alert")).toBeVisible();
  expect(
    await library.evaluate(async (id) => (await chrome.bookmarks.get(id))[0]!.title, trip),
  ).toBe("road_trips");
  await library.reload();
  await library.getByRole("searchbox").fill("fresh context");
  await expect(library.getByRole("link", { name: "Alpine trail" })).toBeVisible();
  await library.getByRole("searchbox").fill("stale context");
  await expect(library.getByRole("article")).toHaveCount(0);
});
