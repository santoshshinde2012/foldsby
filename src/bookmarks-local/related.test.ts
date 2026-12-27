import { describe, expect, it } from "vitest";
import { hostOf, type ManagerBookmark } from "../lib/bookmarks/search";
import { relatedBookmarks } from "./related";

function bookmark(id: string, title: string, url: string, dateAdded = 0): ManagerBookmark {
  return {
    id,
    title,
    url,
    host: hostOf(url),
    dateAdded,
    folderName: "Reading",
    folderPath: "Bookmarks bar / Reading",
    parentId: "1",
  };
}

describe("relatedBookmarks", () => {
  const seed = bookmark("seed", "Pottery glaze recipes", "https://kiln.test/glaze/");

  it("picks the copy with a matching title over a newer path-only match", () => {
    const named = bookmark("a", "Pottery", "https://studio.test/pottery");
    const copy = bookmark("b", "Saved copy", "https://studio.test/pottery?utm_source=x", 9);
    expect(relatedBookmarks(seed, [named, copy])).toEqual([named]);
    expect(relatedBookmarks(seed, [copy, named])).toEqual([named]);
  });

  it("excludes the seed, tracked copies and repeated recommendations before taking the limit", () => {
    const copy = bookmark("copy", seed.title, "http://www.kiln.test/glaze?utm_source=mail");
    const first = bookmark("1", "Glaze recipes", "https://studio.test/1");
    const stronger = bookmark("2", seed.title, "https://studio.test/1/?fbclid=abc");
    const next = bookmark("3", "Pottery", "https://studio.test/2");
    const rows = Object.freeze([first, seed, copy, next, stronger]);
    expect(relatedBookmarks(seed, rows, 2)).toEqual([stronger, next]);
  });

  it("ranks distinctive shared terms above repeated ones and boosts same-site matches", () => {
    const rare = bookmark("rare", "Glaze chemistry", "https://studio.test/1");
    const same = bookmark("same", "More recipes", "https://kiln.test/2");
    const common = [1, 2, 3].map((n) =>
      bookmark(String(n), "Recipes recipes recipes", `https://food.test/${n}`, n),
    );
    expect(relatedBookmarks(seed, [...common, same, rare], 3)).toEqual([rare, same, common[2]]);
  });

  it("does not let duplicate copies make a distinctive word seem common", () => {
    const copies = Array.from({ length: 5 }, (_, i) =>
      bookmark(String(i), "Glaze", `https://studio.test/1?utm_source=${i}`),
    );
    const others = [1, 2].map((i) => bookmark(`other${i}`, "Recipes", `https://food.test/${i}`));
    expect(relatedBookmarks(seed, [...copies, ...others])).toEqual([copies[0], ...others]);
  });

  it("uses whole multilingual words from titles, local notes and decoded paths", () => {
    const subject = bookmark("s", "京都 旅行", "https://journey.test/1");
    const path = bookmark("path", "", "https://photos.test/%E4%BA%AC%E9%83%BD.html");
    const annotated = { ...bookmark("note", "Plan", "https://notes.test/2"), note: "旅行" };
    expect(relatedBookmarks(subject, [path, annotated])).toEqual([annotated, path]);
    expect(relatedBookmarks(seed, [bookmark("other", "Glazed", "https://food.test")])).toEqual([]);
  });

  it("does not infer a topic from the folder, site, generic page words, dates or query strings", () => {
    const subject = bookmark("s", "Kilns guide 2026", "https://news.test/docs/2026?tag=art");
    const other = bookmark("a", "Gardening guide 2026", "https://news.test/docs/2026/?tag=kilns");
    const unrelated = bookmark("b", "Art", "https://photos.test");
    expect(relatedBookmarks(subject, [other, unrelated])).toEqual([]);
  });

  it("ignores script links and keeps title evidence when a path has invalid encoding", () => {
    const script = bookmark("1", seed.title, "java\tscript:alert(1)");
    const valid = bookmark("2", "Pottery", "https://art.test/%ff");
    expect(relatedBookmarks(seed, [script, valid])).toEqual([valid]);
  });

  it("breaks ties by date then native ID, independently of input order, with eight slots by default", () => {
    const rows = Array.from({ length: 10 }, (_, i) =>
      bookmark(String(i), "Glaze", `https://studio.test/${i}`, i === 9 ? 1 : 0),
    );
    const expected = [rows[9], ...rows.slice(0, 7)];
    expect(relatedBookmarks(seed, rows)).toEqual(expected);
    expect(relatedBookmarks(seed, [...rows].reverse())).toEqual(expected);
    expect(relatedBookmarks(seed, rows, 0)).toEqual([]);
  });
});
