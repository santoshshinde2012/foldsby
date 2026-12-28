import { describe, expect, it } from "vitest";
import { hostOf, type ManagerBookmark } from "../../lib/bookmarks/search";
import { pageContext, pathPrefix } from "./context";

function bookmark(
  url: string,
  title: string,
  extra: Partial<ManagerBookmark> = {},
): ManagerBookmark {
  return {
    id: "1",
    title,
    url,
    host: hostOf(url),
    parentId: "inbox",
    folderName: "Inbox",
    folderPath: "Other bookmarks / Inbox",
    dateAdded: 1,
    ...extra,
  };
}

describe("pageContext", () => {
  it("keeps title, path, tags and notes, and drops query strings", () => {
    const page = pageContext(
      bookmark("https://www.example.com/guides/kyoto?token=secret#frag", "Kyoto rail pass", {
        tags: ["travel"],
        note: "Book the hotel",
        pageMeta: "Spring itinerary",
      }),
    );
    expect(page?.host).toBe("example.com");
    expect(page?.terms).toEqual(
      expect.arrayContaining(["kyoto", "rail", "pass", "travel", "hotel"]),
    );
    expect(page?.terms.join(" ")).not.toContain("secret");
    expect(page?.path).toContain("kyoto");
  });

  it("segments Japanese titles and ignores host noise", () => {
    const page = pageContext(bookmark("https://n1.example/onsen", "温泉旅館の選び方"));
    expect(page?.terms.some((term) => term.includes("温泉") || term.includes("旅館"))).toBe(true);
    expect(page?.hostTerms).not.toContain("example");
  });

  it("returns null for private and non-web bookmarks", () => {
    expect(pageContext(bookmark("https://192.0.2.1/admin", "Router"))).toBeNull();
    expect(pageContext(bookmark("file:///tmp/note", "Note"))).toBeNull();
  });

  it("uses the first two path segments as the prefix", () => {
    expect(pathPrefix("/docs/concepts/workloads/pods")).toBe("docs/concepts");
    expect(pathPrefix("/")).toBe("");
  });
});
