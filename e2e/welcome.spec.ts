import { expect, test } from "./fixtures";

test("the first run allows declining and later opting in without processing earlier saves", async ({
  context,
}) => {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const url = new URL("src/bookmarks-local/index.html", worker.url()).href;
  await expect.poll(() => context.pages().some((page) => page.url() === url)).toBe(true);
  const welcome = context.pages().find((page) => page.url() === url)!;
  await expect(welcome.getByRole("searchbox")).toHaveCount(0);
  const closed = welcome.waitForEvent("close");
  await welcome.getByRole("button", { name: "Not now" }).click();
  await closed;
  const page = await context.newPage();
  await page.goto(url);
  await page.evaluate(async () => {
    const created = await chrome.bookmarks.create({
      title: "Alpine trails",
      url: "https://alpine.test/trails",
    });
    if (!created.id) throw new Error("Could not seed bookmark");
  });
  await expect(
    page.getByRole("heading", { name: "Organize your bookmarks with Foldsby" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Agree and open library" }).click();
  await expect(page.getByRole("link", { name: "Alpine trails" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("searchbox")).toBeVisible();
  expect(
    await page.evaluate(
      async () =>
        (await chrome.storage.session.get("bookmarks.recentSave"))["bookmarks.recentSave"],
    ),
  ).toBeUndefined();
});
