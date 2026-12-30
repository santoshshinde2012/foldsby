import { expect, it } from "vitest";
import { parseBackup } from "./backup";

const valid = {
  version: 1 as const,
  exportedAt: 1,
  notes: [],
  contexts: [],
  rules: [],
  tags: [],
  metadata: [],
};

it("accepts a strict backup document", () => {
  expect(parseBackup(valid).version).toBe(1);
});

it("rejects unknown fields and malformed rows", () => {
  expect(() => parseBackup({ ...valid, extra: true })).toThrow();
  expect(() => parseBackup({ ...valid, notes: [{ bookmarkId: "1" }] })).toThrow();
  expect(() => parseBackup(null)).toThrow();
  expect(() => parseBackup("{")).toThrow();
});

const page = { bookmarkId: "b", url: "https://example.test/page" };
const note = { ...page, note: "" };
const metadata = {
  ...page,
  description: "Page",
  ogDescription: "",
  keywords: "",
  capturedAt: 10,
};
const rule = {
  scope: "host",
  key: "example.test",
  folderName: "Reading",
  hits: 1,
  misses: 0,
  lastUsed: 1,
};

it.each([
  ["note with an invalid URL", { notes: [{ ...note, url: "page" }] }],
  ["note with a non-web URL", { notes: [{ ...note, url: "file:///txt" }] }],
  ["note without an ID", { notes: [{ ...note, bookmarkId: " " }] }],
  ["tag with an invalid URL", { tags: [{ ...page, url: "page", tags: ["read"] }] }],
  ["invalid metadata URL", { metadata: [{ ...metadata, url: "javascript:alert(1)" }] }],
  ["empty folder path", { contexts: [{ folderId: "f", context: "travel", folderPath: " " }] }],
  ["repeated note", { notes: [note, { ...note, note: "double" }] }],
  [
    "repeated tag record",
    {
      tags: [
        { ...page, tags: ["trip"] },
        { ...page, tags: ["another"] },
      ],
    },
  ],
  ["repeated metadata", { metadata: [metadata, metadata] }],
  [
    "repeated context",
    {
      contexts: [
        { folderId: "f", context: "a" },
        { folderId: "f", context: "b" },
      ],
    },
  ],
  ["competing rules", { rules: [rule, { ...rule, folderName: "Elsewhere" }] }],
  ["empty filing destination", { rules: [{ ...rule, folderName: " " }] }],
  ["orphan topic", { topics: [{ name: "Trips", aliases: [], parent: "Missing" }] }],
  ["ambiguous alias", { topics: [{ name: "Trips", aliases: ["TRIPS"] }] }],
] as const)("rejects %s before remapping", (_name, rows) => {
  expect(() => parseBackup({ ...valid, ...rows })).toThrow();
});

it("distinguishes a legacy backup from an explicitly empty topic catalog", () => {
  expect(parseBackup(valid).topics).toBeUndefined();
  expect(parseBackup({ ...valid, topics: [] }).topics).toEqual([]);
});

it("can restore existing bulk tags for Chrome bookmarks and normalizes tag spelling", () => {
  const tags = [{ ...page, url: "chrome://extensions/", tags: [" Read ", "read"] }];
  expect(parseBackup({ ...valid, tags }).tags).toEqual([{ ...tags[0], tags: ["Read"] }]);
});
