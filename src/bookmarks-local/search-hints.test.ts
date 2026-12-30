import { expect, it } from "vitest";
import { searchBookmarks, type ManagerBookmark } from "../lib/bookmarks/search";
import { withLinkContext } from "./link-context";

const bm: ManagerBookmark = {
  title: "Unlabeled",
  id: "17",
  url: "",
  parentId: "2",
  host: "",
  folderName: "Read",
  folderPath: "Bar / Read",
  dateAdded: 0,
};
it.each([
  ["http://10.1.2.3:8080/secret", "Private network"],
  ["http://localhost:7777/secret", "Local server"],
  ["file:///secret/report.html", "Local files"],
  ["filesystem:https://example.test/secret", "Browser storage"],
  ["chrome://flags/#secret", "Chrome flags"],
])("indexes a coarse resource type without exposing private details %s", (url, term) => {
  const original = Object.freeze({ ...bm, url, title: "Secret postgres password" });
  const [b] = withLinkContext([original]);
  expect(b?.suggestedKeywords).toContain(term);
  expect(b?.topicTerms).not.toMatch(/secret|postgres|password|8080|10\.1|7777/iu);
  expect(searchBookmarks([b!], '"' + term + '"')).toHaveLength(1);
  expect(b?.namingTopicNames).toBeUndefined();
  expect(withLinkContext([b!])).toEqual([b]);
  expect(original).not.toHaveProperty("suggestedKeywords");
});
it.each([
  ["https://staging.example.org/app", "Test", "Staging sites"],
  ["https://example.org/", "Example", "Site homepages"],
  ["https://example.org/a", "Online HTML previewer", "HTML editors"],
  ["https://docs.google.com/spreadsheets/d/xyz", "My sheet", "Spreadsheets"],
  ["https://news.google.com/", "News", "News"],
  ["https://www.google.com/", "Google", "Web search"],
  ["https://example.org/", "Launching soon", "Coming soon"],
  ["https://example.org/demo", "Example", "Demos"],
  ["https://demo.example.org/app", "Example", "Demos"],
  ["https://google.com/?private=1", "Google", "Web search"],
])("derives a bounded role from corroborated evidence on %s", (url, title, term) => {
  const [b] = withLinkContext([{ ...bm, url, title }]);
  expect(b?.suggestedKeywords).toContain(term);
  expect(b?.directTopicNames).toBeUndefined();
});
it.each([
  "data:text/plain,staging",
  "javascript:alert('hello')",
  "chrome-extension://secret",
  "https://example.org/oauth/demo",
  "https://example.org/?demo=1",
  "https://example.org/#staging",
  "https://user:pass@staging.example.org/",
  "https://example.org/secret/demo",
  "https://example.org/demo?id=123#x/secret",
])("does not use opaque or unsafe evidence on %s", (url) => {
  const [b] = withLinkContext([{ ...bm, url }]);
  expect(b?.suggestedKeywords?.join(" ") ?? "").not.toMatch(/secret|staging|123/i);
  if (!url.startsWith("https://example.org/demo?")) expect(b?.suggestedKeywords).toBeUndefined();
});
