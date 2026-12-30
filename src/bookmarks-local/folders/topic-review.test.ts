import { expect, it } from "vitest";
import { TopicCatalogSchema } from "../../lib/bookmarks/topic-catalog";
import { previewSelection, reviewRows, toggleTopic, type TopicPreview } from "./topic-review";

const preview: TopicPreview = {
  catalog: [{ name: "Engineering", aliases: [] }],
  suggestions: [
    { topic: { name: "SQL", parent: "Data", aliases: ["structured queries"] }, count: 1 },
    { topic: { name: "Data", parent: "Engineering", aliases: [] }, count: 2 },
    { topic: { name: "Java", parent: "Engineering", aliases: [] }, count: 1 },
  ],
  bookmarks: ["SQL", "Java and data", "Other"].map((title, index) => ({
    id: String(index),
    title,
    url: "https://example.org",
    host: "example.org",
    parentId: "f",
    folderName: "Misc",
    folderPath: "Misc",
    dateAdded: 0,
  })),
};
const rows = reviewRows(preview);
it("selects the missing parents even when filtering by alias and removes descendants on deselect", () => {
  const sql = rows.find((r) => r.terms.includes("structured queries"))!;
  expect(sql.ancestors).toEqual(["Engineering", "Data"]);
  const next = toggleTopic(rows, new Set(["Java"]), sql);
  expect(next).toEqual(new Set(["Java", "Data", "SQL"]));
  expect(toggleTopic(rows, next, rows[0]!)).toEqual(new Set(["Java"]));
  expect(next.size).toBe(3);
});
it("counts unique covered bookmarks after removing a child and retains all saved topics", () => {
  const plan = previewSelection(preview, new Set(["Java", "Data"]));
  expect(plan.covered).toBe(1);
  expect(plan.matches.get("Data")?.map((b) => b.title)).toEqual(["Java and data"]);
  expect(plan.additions.map((t) => t.name)).toEqual(["Data", "Java"]);
  expect(TopicCatalogSchema.parse(plan.catalog)[0]).toEqual(preview.catalog[0]);
  expect(preview.catalog).toHaveLength(1);
  expect(previewSelection(preview, new Set(["SQL", "Java", "Data"])).covered).toBe(2);
});
