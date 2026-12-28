import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { z } from "zod";
import { UI_LOCALES } from "../src/shared/languages";

const schema = z.record(
  z.string(),
  z.object({
    message: z.string().min(1),
    placeholders: z
      .record(z.string(), z.object({ content: z.string().regex(/^\$[1-9]$/) }))
      .optional(),
  }),
);
const read = (code: string) =>
  schema.parse(JSON.parse(readFileSync(`locales/${code}/messages.json`, "utf8")));
const brand = "Foldsby";
const english = read("en");
const required = Object.keys(english).filter((key) => !key.endsWith("_one"));
it("ships every supported language", () => {
  expect(readdirSync("locales").sort()).toEqual(UI_LOCALES.map((row) => row.chrome).sort());
});
it.each(UI_LOCALES)("validates Chrome messages and substitutions in $chrome", ({ chrome }) => {
  const catalog = read(chrome);
  expect(catalog.common_catalog_locale?.message).toBe(chrome);
  expect(catalog.bookmarks_local_brand?.message).toBe(brand);
  expect(catalog.bookmarks_local_title?.message).toContain(brand);
  expect(readFileSync(`store/descriptions/${chrome}.txt`, "utf8")).toContain(brand);
  expect(catalog.bookmarks_local_description!.message.length).toBeLessThanOrEqual(132);
  expect(required.filter((k) => !catalog[k])).toEqual([]);
  for (const [key, item] of Object.entries(catalog)) {
    const template = english[key] ?? english[key.replace(/_(zero|one|two|few|many)$/, "_other")];
    expect(template, key).toBeDefined();
    expect(item.placeholders, key).toEqual(template?.placeholders);
    if (template?.message.includes(brand)) expect(item.message, key).toContain(brand);
  }
});
