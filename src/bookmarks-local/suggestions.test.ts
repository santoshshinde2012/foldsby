import { describe, expect, it } from "vitest";
import { hostOf, searchBookmarks, type ManagerBookmark } from "../lib/bookmarks/search";
import { suggestedSearches } from "./suggestions";

function page(title: string, url: string): ManagerBookmark {
  return {
    id: url,
    title,
    url,
    host: hostOf(url),
    parentId: "1",
    folderName: "Reading",
    folderPath: "Bookmarks bar / Reading",
    dateAdded: 0,
  };
}

function pair(title: string, site: string): ManagerBookmark[] {
  return [1, 2].map((i) => page(title, `https://${site}/${i}`));
}

describe("suggestedSearches", () => {
  it("prioritizes recurring topics, collapses aliases and omits sites already covered", () => {
    const recent = [
      ...pair("Glaze recipes", "studio.test"),
      page("ES6 handbook", "https://language.test/1"),
      page("ECMAScript reference", "https://language.test/2"),
      ...pair("React hooks", "react.dev"),
      page("Redux", "https://state.test/1"),
    ];
    const labels = suggestedSearches(recent);
    expect(labels).toEqual(["React", "JavaScript", "studio.test"]);
    for (const label of labels)
      expect(searchBookmarks(recent, label).length).toBeGreaterThanOrEqual(2);
  });

  it("never counts a second save of the same canonical page toward a topic or site", () => {
    expect(
      suggestedSearches([
        page("React", "https://www.studio.test/guide/"),
        page("React", "http://studio.test/guide?utm_source=mail"),
      ]),
    ).toEqual([]);
  });

  it("verifies punctuation, multiword names and long-tail topics with the actual ranker", () => {
    const recent = [
      ...pair("Node.js", "server.test"),
      ...pair("Ruby on Rails", "framework.test"),
      ...pair("Tailscale routers", "tailscale.test"),
      ...pair("BigQuery", "analytics.test").map((row) => ({ ...row, note: "Google Cloud" })),
    ];
    // BigQuery classifies as Google Cloud. Searching those two words cannot
    // find these titles, so the site should still be offered instead.
    expect(suggestedSearches(recent)).toEqual([
      "Node.js",
      "Ruby on Rails",
      "Tailscale",
      "analytics.test",
    ]);
  });

  it("does not mine notes, folder names, paths, URL-shaped titles, queries or fragments", () => {
    const rows = ["a.test", "b.test"].map((site) => {
      const url = `https://${site}/react/docker?q=python#git`;
      return { ...page(`Saved ${url}`, url), note: "PHP", folderPath: "Linux" };
    });
    expect(suggestedSearches(rows)).toEqual([]);
  });

  it("ignores malformed, non-web, credentialed and private addresses", () => {
    expect(
      suggestedSearches([
        ...pair("React", "192.0.2.2"),
        ...pair("React", "[::1]"),
        ...pair("React", "localhost"),
        ...pair("React", "user@account.test"),
        page("React", "javascript:void(0)"),
        page("React", "file:///private"),
        page("React", "missing protocol"),
      ]),
    ).toEqual([]);
  });

  it("stops at 250 recent saves and shows at most five, newest first on ties", () => {
    const newest = Array.from({ length: 250 }, (_, i) => page("Reading", `https://s${i}.test/`));
    expect(suggestedSearches([...newest, ...pair("React", "react.dev")])).toEqual([]);
    const topics = ["React", "Docker", "Kotlin", "Rust", "Swift", "Python"];
    expect(suggestedSearches(topics.flatMap((topic) => pair(topic, `${topic}.test`)))).toEqual(
      topics.slice(0, 5),
    );
  });
});
