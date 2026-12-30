import { expect, it } from "vitest";
import { hostOf, isAddressQuery, searchBookmarks, type ManagerBookmark } from "./search";

const page = (id: string, title: string, url: string): ManagerBookmark => ({
  id,
  title,
  url,
  host: hostOf(url),
  folderName: "Reading",
  folderPath: "Bar / Reading",
  parentId: "1",
  dateAdded: 1,
});

it("recognizes URL input without taking ordinary headings or collections out of search", () => {
  for (const text of [
    "https://react.dev/hooks",
    "https://",
    "file:///book",
    "chrome://bookmarks/",
    "mailto:docs@example.org",
    "custom:page",
    "java\nscript:alert(1)",
    "\u0001javascript: alert(1)",
    "data: text/plain,example",
  ]) {
    expect(isAddressQuery(text), text).toBe(true);
  }
  for (const text of [
    "Node.js: architecture",
    "Hooks: a guide",
    "react.dev",
    "collection:Books",
    " Collection: Design Patterns ",
    "C++",
  ]) {
    expect(isAddressQuery(text), text).toBe(false);
  }
});

it("keeps pasted web address matches anchored to the site and case-sensitive path", () => {
  const pages = [
    page("lookalike", "example.test Guide", "https://example.test.other/Guide"),
    page("different", "guide", "https://example.test/guide"),
    page("exact", "Reading list", "https://example.test/Guide"),
    page("other", "https://example.test/Guide", "https://other.test/"),
  ];
  const ids = (q: string) => searchBookmarks(pages, q).map((row) => row.bm.id);
  expect(ids("https://EXAMPLE.test/Guide")).toEqual(["exact"]);
  expect(ids("https://example.test/Guid")).toEqual(["exact"]);
  expect(ids("https://example.test")).toEqual(["different", "exact"]);
  expect(ids("https://example.test/Missing")).toEqual([]);
});

it("prefers an actual host to an unrelated title, an embedded name or an imitating host", () => {
  const pages = [
    page("imitation", "react.dev", "https://react.dev.other/react/dev"),
    page("mention", "react.dev", "https://blog.test/react.dev"),
    page("direct", "Hooks", "https://react.dev/hooks"),
  ];
  for (const q of ["react.dev", "www.react.dev", "REACT.DEV/"]) {
    expect(searchBookmarks(pages, q, { limit: 1 })[0]?.bm.id, q).toBe("direct");
  }
});

it("puts the exact selected heading above titles and paths repeating the same words", () => {
  const pages = [
    page(
      "other",
      "Design Pattern, Decorator and Decorator variants",
      "https://pattern.example/design-pattern/decorator",
    ),
    page("heading", "Decorator\u00a0Design Pattern", "https://example.test/guide"),
  ];
  expect(searchBookmarks(pages, "decorator design pattern").map((r) => r.bm.id)).toEqual([
    "heading",
    "other",
  ]);
});

it("matches canonically equivalent text in direct fields without dropping diacritics", () => {
  const base = page("lesson", "Lesson", "https://example.test/guide");
  const nfd = "Cafe\u0301";
  for (const field of [
    { title: nfd },
    { folderPath: "Bar / " + nfd },
    { tags: [nfd] },
    { note: nfd },
    { pageMeta: nfd },
  ]) {
    expect(searchBookmarks([{ ...base, ...field }], "Café")).toHaveLength(1);
  }
  expect(searchBookmarks([{ ...base, title: "Café" }], nfd)).toHaveLength(1);
  expect(searchBookmarks([{ ...base, title: "Cafe" }], "Café")).toHaveLength(0);
});

it("preserves programming literals in folders and tags through mixed queries", () => {
  const item = page("code", "Patterns", "https://example.test/guide");
  const rows = [
    { ...item, tags: ["C#"] },
    { ...item, id: "native", folderPath: "Bar / C++" },
    { ...item, id: "plain", tags: ["C"] },
  ];
  expect(searchBookmarks(rows, "C++ patterns").map((hit) => hit.bm.id)).toEqual(["native"]);
  expect(searchBookmarks(rows, "C# patterns").map((hit) => hit.bm.id)).toEqual(["code"]);
});

it("keeps both international site addresses and literal names searchable", () => {
  const rows = [
    page("label", "Café.example", "https://other.example/"),
    page("site", "Menu", "https://xn--caf-dma.example/"),
  ];
  expect(searchBookmarks(rows, "Café.example").map((r) => r.bm.id)).toEqual(["site", "label"]);
});

it("puts an explicit dotted language tag or folder before disconnected words", () => {
  const rows = [
    page("loose", "Node tutorial about JS", "https://node.example/js"),
    { ...page("tag", "Manual", "https://example.test/code"), tags: ["Node.js"] },
    {
      ...page("folder", "Guides", "https://example.test/guide"),
      folderPath: "Bar / Node.js",
      folderName: "Node.js",
    },
  ];
  expect(searchBookmarks(rows, "Node.js").map((r) => r.bm.id)).toEqual(["tag", "folder", "loose"]);
});

it("prioritizes a saved root address even if it has no trailing slash", () => {
  const rows = [
    { ...page("child", "News", "https://example.test/news"), dateAdded: Date.now() },
    page("root", "Start", "https://example.test"),
  ];
  expect(searchBookmarks(rows, "https://example.test", { limit: 1 })[0]?.bm.id).toBe("root");
});

it("keeps host priority when only the page title repeats www", () => {
  const rows = [
    page("wrong", "www.react.dev", "https://other.test/"),
    page("direct", "Hooks", "https://react.dev/hooks"),
  ];
  expect(searchBookmarks(rows, "www.react.dev", { limit: 1 })[0]?.bm.id).toBe("direct");
});
