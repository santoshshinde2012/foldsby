import { describe, expect, it } from "vitest";
import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { hostOf, type ManagerBookmark } from "../../lib/bookmarks/search";
import { bm25, buildLibraryIndex } from "./profile";

function folder(id: string, name: string): ManagerFolder {
  return { id, name, parentId: "other", path: name, depth: 1, count: 0, totalCount: 0 };
}

function page(id: string, parentId: string, title: string, url: string): ManagerBookmark {
  return {
    id,
    title,
    url,
    host: hostOf(url),
    parentId,
    folderName: parentId,
    folderPath: parentId,
    dateAdded: 10,
  };
}

describe("buildLibraryIndex", () => {
  const folders = [folder("travel", "Travel"), folder("cook", "Cooking")];

  it("counts a disputed copy in neither folder", () => {
    const index = buildLibraryIndex(folders, [
      page("a", "travel", "Kyoto", "https://one.example/kyoto"),
      page("b", "cook", "Kyoto copy", "https://one.example/kyoto"),
      page("c", "cook", "Pasta", "https://two.example/pasta"),
    ]);
    expect(index.profiles.get("travel")?.pages).toHaveLength(0);
    expect(index.profiles.get("cook")?.pages.map((item) => item.id)).toEqual(["c"]);
  });

  it("excludes the page being filed and scores a distinctive term above a common one", () => {
    const bookmarks = [
      page("keep", "travel", "Kyoto rail", "https://one.example/kyoto"),
      page("probe", "travel", "Osaka rail", "https://two.example/osaka"),
      page("pasta", "cook", "Tomato pasta", "https://three.example/pasta"),
      page("bread", "cook", "Sourdough bread", "https://four.example/bread"),
    ];
    const index = buildLibraryIndex(folders, bookmarks, "probe");
    expect(index.profiles.get("travel")?.pages.map((item) => item.id)).toEqual(["keep"]);
    const travel = index.profiles.get("travel")!;
    const cook = index.profiles.get("cook")!;
    expect(bm25(index, travel, ["kyoto"])).toBeGreaterThan(bm25(index, cook, ["kyoto"]));
    expect(bm25(index, travel, ["missing"])).toBe(0);
  });

  it("records folder keywords in the profile", () => {
    const index = buildLibraryIndex(folders, [
      {
        ...page("a", "travel", "Lisbon", "https://one.example/lisbon"),
        folderContext: "itinerary",
      },
    ]);
    expect(index.profiles.get("travel")?.keywordTerms).toContain("itinerary");
  });
});
