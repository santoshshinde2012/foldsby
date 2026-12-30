import { expect, test } from "./fixtures";

test("the toolbar keeps the note, tags and save feedback tied to the displayed bookmark", async ({
  library,
  context,
}) => {
  const create = (title: string, url: string) =>
    library.evaluate((page) => chrome.bookmarks.create(page), { title, url });

  await create("Decorator Design Pattern", "https://patterns.test/decorator");
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 320, height: 600 });
  await popup.goto(library.url() + "?review");
  const note = popup.getByRole("textbox", { name: "Why you saved this page" });
  const tags = popup.getByRole("textbox", { name: "Tags", exact: true });
  const save = popup.getByRole("button", { name: "Save note and tags" });
  const saved = popup.getByText("Saved", { exact: true });
  await expect(popup.getByText("Decorator Design Pattern", { exact: true })).toBeVisible();
  await note.fill("Review wrappers");
  await tags.fill("structural");
  await expect(save).toBeEnabled();

  // Both bookmarks remain in Chrome. Only the current one may receive edits.
  await create("System Design Primer", "https://architecture.test/primer");
  await expect(popup.getByText("System Design Primer", { exact: true })).toBeVisible();
  await expect(note).toHaveValue("");
  await expect(tags).toHaveValue("");
  await expect(save).toBeDisabled();

  await note.fill("Read about sharding");
  await tags.fill("databases");
  await save.click();
  await expect(saved).toBeVisible();
  await expect(save).toBeDisabled();
  await tags.fill("databases, scaling");
  await expect(saved).toBeHidden();
  await expect(save).toBeEnabled();

  await popup.reload();
  await expect(note).toHaveValue("Read about sharding");
  await expect(tags).toHaveValue("databases");
  await expect(save).toBeDisabled();
  await expect(
    library.getByRole("article", { name: "System Design Primer", exact: true }),
  ).toContainText("Read about sharding");
  const previous = library.getByRole("article", { name: "Decorator Design Pattern", exact: true });
  await expect(previous).toBeVisible();
  await expect(previous).not.toContainText("Read about sharding");
  await expect(previous).not.toContainText("Review wrappers");
});
