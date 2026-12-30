import { expect, it } from "vitest";
import { TopicCatalogSchema, topicKey } from "./topic-catalog";

const code = { name: "Development", aliases: ["Programming"] };
const child = { name: "TypeScript", aliases: ["TS"], parent: "Development" };

it("normalizes names and resolves parents even when children come first", () => {
  const raw = [
    { ...child, parent: "  DEVELOPMENT  " },
    code,
    { name: " Cafe\u0301   au lait ", aliases: ["  Milk     coffee "] },
  ] as const;
  expect(TopicCatalogSchema.parse(raw)).toEqual([
    child,
    code,
    { name: "Café au lait", aliases: ["Milk coffee"] },
  ]);
  expect(raw[0].parent).toBe("  DEVELOPMENT  ");
  expect(topicKey("  Cafe\u0301 \t Au  LAIT  ")).toBe("café au lait");
});

it.each([
  ["duplicate name", [code, { ...child, name: "development" }]],
  ["name reused by an alias", [code, { ...child, aliases: [" DEVELOPMENT "] }]],
  ["shared alias", [code, { ...child, aliases: ["PROGRAMMING"] }]],
  ["duplicate alias", [{ ...code, aliases: ["Long name", "long   NAME"] }]],
  ["equivalent accents", [{ ...code, aliases: ["Cafe\u0301", "CAFÉ"] }]],
  ["case expansions", [{ ...code, aliases: ["Straße", "STRASSE"] }]],
  ["alias as parent", [code, { ...child, parent: "programming" }]],
  ["missing parent", [child]],
  ["self reference", [{ ...code, parent: "development" }]],
  ["cycle", [{ ...code, parent: "TypeScript" }, child]],
  ["unknown field", [{ ...code, url: "https://example.test" }]],
  ["malformed alias", [{ ...code, aliases: ["<bad>"] }]],
  ["empty name", [{ ...code, name: " " }]],
  ["oversized name", [{ ...code, name: "a".repeat(41) }]],
  ["oversized alias", [{ ...code, aliases: ["a".repeat(41)] }]],
  ["too many aliases", [{ ...code, aliases: Array.from({ length: 13 }, (_, i) => "A" + i) }]],
  ["too many topics", Array.from({ length: 129 }, (_, i) => ({ name: "T" + i, aliases: [] }))],
] as const)("rejects %s", (_reason, catalog) => {
  expect(TopicCatalogSchema.safeParse(catalog).success).toBe(false);
});

it("accepts the exact size limits and preserves technical terms", () => {
  const catalog = Array.from({ length: 128 }, (_, i) => ({
    name: ("T" + i).padEnd(40, "-"),
    aliases: Array.from({ length: 12 }, (_, j) => "A" + i + "." + j),
  }));
  catalog[0]!.aliases = ["C++", "C#", "F#", "Node.js", "foo_bar", "你好", "पुणे"];
  expect(TopicCatalogSchema.parse(catalog)).toEqual(catalog);
});
