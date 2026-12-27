import { expect, it } from "vitest";
import { isPrivateHost } from "../../lib/bookmarks/link-health";
import {
  normalizeFolderName,
  STANDARD_CATEGORIES,
  tokenize,
  TOPIC_LEXICON,
} from "../../shared/bookmarks";
import { concepts } from "./concept-catalog";

it("complements the existing topics with compact, distinct word sets", () => {
  expect(concepts.length).toBeGreaterThanOrEqual(25);
  const names = new Set(
    [...TOPIC_LEXICON.map((t) => t.topic), ...STANDARD_CATEGORIES.map((c) => c.name)].map(
      normalizeFolderName,
    ),
  );
  for (const { label, terms } of concepts) {
    const name = normalizeFolderName(label);
    expect(name).toBeTruthy();
    expect(names.has(name), label).toBe(false);
    names.add(name);
    const words = tokenize(terms);
    expect(words.length, label).toBeGreaterThanOrEqual(15);
    expect(words.length, label).toBeLessThanOrEqual(30);
    expect(new Set(words).size, label).toBe(terms.split(" ").length);
    expect(terms).toMatch(/^[a-z0-9]+(?: [a-z0-9]+)*$/u);
  }
});

it("uses distinct public hostnames without page paths, private addresses or general publishing sites", () => {
  const domains = concepts.flatMap((c) => c.domains ?? []);
  expect(new Set(domains).size).toBe(domains.length);
  for (const domain of domains) {
    expect(domain).toMatch(/^(?:[a-z0-9-]+\.)+[a-z]+$/u);
    expect(isPrivateHost(domain)).toBe(false);
    expect(domain).not.toMatch(
      /^(?:www\.|github\.com$|youtube\.com$|medium\.com$|reddit\.com$|google\.com$)/u,
    );
  }
});

it.each([
  ["Photography", "shutter aperture lens exposure portrait photo"],
  ["Typography", "font typeface kerning"],
  ["Databases", "schema query relational"],
  ["Mobile", "android ios flutter"],
  ["Writing", "manuscript editing proofreading"],
  ["Travel planning", "itinerary flight hotel"],
  ["Recipes", "ingredient cooking dinner"],
  ["Sports", "team league tournament"],
  ["Online courses", "lecture syllabus assignment"],
])("connects related terms to %s without conflating neighboring subjects", (label, terms) => {
  const wanted = tokenize(terms);
  expect(
    concepts
      .filter((c) => {
        const words = new Set(tokenize(c.terms));
        return wanted.every((w) => words.has(w));
      })
      .map((c) => c.label),
  ).toEqual([label]);
});
