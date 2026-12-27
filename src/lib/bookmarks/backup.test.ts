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
