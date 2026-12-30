import { expect, it } from "vitest";
import { draftTags, tagsFit, TAG_INPUT_LIMIT } from "./tag-draft";

it("keeps multiword tags intact across localized separators and rejects overflow before saving", () => {
  expect(draftTags("Engineering ， front end、採用،مقالة;\n CSS, ")).toEqual([
    "Engineering",
    "front end",
    "採用",
    "مقالة",
    "CSS",
  ]);
  const labels = Array.from({ length: 12 }, (_, i) => String(i).padStart(40, "x"));
  const text = labels.join(", ");
  expect(text).toHaveLength(TAG_INPUT_LIMIT);
  expect(tagsFit(text)).toBe(true);
  expect(tagsFit(text + ", overflow")).toBe(false);
  expect(tagsFit("C++, C#, React.js, frontend")).toBe(true);
  expect(tagsFit("a".repeat(41))).toBe(false);
  expect(tagsFit("javascript:alert")).toBe(false);
});
