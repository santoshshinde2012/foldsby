import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { cleanupBuckets, cleanupSelection } from "./cleanup-buckets";

const { folders } = projectTree([
  {
    id: "root",
    parentId: "0",
    title: "Shelf",
    syncing: false,
    children: ["A", "B", "C"].map((id) => ({
      id,
      title: id,
      parentId: "root",
      children: [],
      syncing: false,
    })),
  },
]);

it("limits approval to the current filter and page even with stale selections", () => {
  const { empty } = cleanupBuckets(
    folders,
    {
      items: ["A", "B", "C"].map((source) => ({ kind: "empty", source, reason: "vacant" })),
      native: [],
      smart: [],
    },
    "Unclear",
  );
  const checked = new Set(["A", "B", "C"]);
  const first = cleanupSelection(empty, "", 1, checked);
  expect(first.chosen.map(({ row }) => row.source)).toEqual(["A"]);
  expect(first.removed).toBe(1);
  expect(
    cleanupSelection(empty, " shelf / b ", 10, checked).chosen.map(({ row }) => row.source),
  ).toEqual(["B"]);
  expect(cleanupSelection(empty, "unknown", 10, checked).chosen).toEqual([]);
});

it("keeps pending keywords separate from Chrome approvals and excludes read-only topics", () => {
  const { semantic } = cleanupBuckets(
    folders,
    {
      items: [
        { kind: "semantic", source: "A", reason: "wait", clues: [] },
        {
          kind: "semantic",
          source: "B",
          reason: "known",
          topic: "Photo",
          clues: ["title"],
          keyword: "photography",
        },
      ],
      native: [],
      smart: [],
    },
    "Unclear",
  );
  const state = cleanupSelection(semantic, "", 10, new Set(["A", "B"]));
  expect(state.keywords).toEqual(new Map([["B", "photography"]]));
  expect(state.selectable).toHaveLength(1);
  expect(state.chosen).toEqual([]);
  expect(state.removed).toBe(0);
  expect(state.bookmarks).toBe(0);
});
