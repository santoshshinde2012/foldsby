import { describe, expect, it } from "vitest";
import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { hostOf, type ManagerBookmark } from "../../lib/bookmarks/search";
import type { FilingRule } from "../../shared/bookmarks";
import { suggestFolder } from "./rank";

function folder(id: string, name: string, extra: Partial<ManagerFolder> = {}): ManagerFolder {
  return {
    id,
    name,
    parentId: "1",
    path: name,
    depth: 1,
    count: 0,
    totalCount: 0,
    ...extra,
  };
}
const bar = folder("1", "Bar", { parentId: "0", depth: 0 });
const a = folder("a", "Project Amber");
const b = folder("b", "Project Blue");
const folders = [bar, a, b];

function page(parent: ManagerFolder, url: string, title = ""): ManagerBookmark {
  return {
    id: parent.id + url,
    title,
    url,
    host: hostOf(url),
    parentId: parent.id,
    folderName: parent.name,
    folderPath: parent.path,
    dateAdded: 0,
  };
}
const seed = page(bar, "https://studio.test/new");
const history = [page(a, "https://studio.test/1"), page(a, "https://studio.test/2")];
const taught: FilingRule = {
  scope: "host",
  key: seed.host,
  folderName: b.name,
  taught: true,
  hits: 1,
  misses: 0,
  lastUsed: 1,
};

describe("suggestFolder", () => {
  it("infers an opaque folder from distinct earlier saves on the same site", () => {
    const data = { folders, bookmarks: [seed, ...history, page(b, "https://elsewhere.test")] };
    expect(suggestFolder(seed, data, [])).toEqual({
      destination: a,
      reason: "site",
      evidence: "studio.test",
      count: 2,
    });
  });

  it("prefers a taught choice over history and requires corroboration for inferred rules", () => {
    const data = { folders, bookmarks: history };
    expect(suggestFolder(seed, data, [taught])).toEqual({
      destination: b,
      reason: "learned",
      evidence: seed.host,
      count: 1,
    });
    expect(suggestFolder(seed, data, [{ ...taught, taught: false }])?.destination).toBe(a);
    expect(suggestFolder(seed, data, [{ ...taught, misses: 99 }])?.destination).toBe(a);
  });

  it("declines ambiguous or missing learned destinations instead of substituting a guess", () => {
    const data = { folders: [...folders, folder("3", "project blue")], bookmarks: history };
    expect(suggestFolder(seed, data, [taught])).toBeNull();
    expect(suggestFolder(seed, data, [{ ...taught, folderName: "Gone" }])).toBeNull();
  });

  it("groups topic aliases across sites, with one vote per page", () => {
    const bookmarks = [
      page(a, "https://first.test", "JSX and Redux"),
      page(a, "https://second.test", "ReactJS basics"),
    ];
    const item = page(bar, "https://react.dev/reference", "State as a snapshot");
    expect(suggestFolder(item, { folders, bookmarks }, [])).toEqual({
      destination: a,
      reason: "topic",
      evidence: "React",
      count: 2,
    });
  });

  it("recognizes a repeated multilingual title word without using generic page labels", () => {
    const bookmarks = [
      page(a, "https://one.test", "陶芸 guide"),
      page(a, "https://two.test", "陶芸 guide"),
    ];
    const data = { folders, bookmarks };
    expect(suggestFolder({ ...seed, title: "陶芸" }, data, [])?.evidence).toBe("陶芸");
    expect(suggestFolder({ ...seed, title: "Guide" }, data, [])).toBeNull();
  });

  it("uses an unambiguous folder name or topic parent when there is no history", () => {
    const web = folder("web", "Infra");
    const data = { folders: [...folders, web], bookmarks: [] };
    const item = page(bar, "https://kubernetes.io/docs");
    expect(suggestFolder(item, data, [])).toEqual({
      destination: web,
      reason: "name",
      evidence: "Kubernetes",
      count: 0,
    });
    const exact = folder("exact", "Kubernetes");
    data.folders.push(exact);
    expect(suggestFolder(item, data, [])?.destination).toBe(exact);
    data.folders.push(folder("second", "Kubernetes"));
    expect(suggestFolder(item, data, [])).toBeNull();
  });

  it("excludes tracked copies of the new page and duplicate past saves", () => {
    const bookmarks = [
      page(a, "http://www.studio.test/new/?utm_source=copy"),
      page(a, "https://studio.test/1"),
      page(a, "https://studio.test/1?fbclid=2"),
    ];
    expect(suggestFolder(seed, { folders, bookmarks }, [])).toBeNull();
  });

  it("discards disputed copies and declines equal votes regardless of tree order", () => {
    const bookmarks = [...history, page(b, "https://studio.test/1")];
    expect(suggestFolder(seed, { folders, bookmarks }, [])).toBeNull();
    const ties = [...history, page(b, "https://studio.test/3"), page(b, "https://studio.test/4")];
    expect(suggestFolder(seed, { folders, bookmarks: ties }, [])).toBeNull();
    expect(suggestFolder(seed, { folders, bookmarks: ties.reverse() }, [])).toBeNull();
  });

  it("rejects a divided site vote tied with a topic even if the topic is visited first", () => {
    const c = folder("c", "Spare");
    const bookmarks = [
      page(a, "https://one.test", "React"),
      page(a, "https://two.test", "Redux"),
      ...history,
      page(b, "https://studio.test/3"),
      page(c, "https://studio.test/4"),
    ];
    const data = { folders: [...folders, c], bookmarks };
    const item = { ...seed, title: "React" };
    expect(suggestFolder(item, data, [])).toBeNull();
    expect(suggestFolder(item, { ...data, bookmarks: bookmarks.reverse() }, [])).toBeNull();
  });

  it("does not move the winner to a runner-up when the current folder is already best", () => {
    const data = { folders, bookmarks: history };
    expect(suggestFolder(page(a, seed.url), data, [])).toBeNull();
    expect(suggestFolder(page(b, seed.url), data, [taught])).toBeNull();
  });

  it("excludes managed, permanent, untitled and different sync destinations from every source", () => {
    const blocked: Partial<ManagerFolder>[] = [
      { unmodifiable: "managed" },
      { folderType: "bookmarks-bar" },
      { depth: 0, parentId: "0" },
      { untitled: true },
      { name: " " },
      { syncing: true },
    ];
    for (const extra of blocked) {
      const target = folder("a", "Studio", extra);
      const data = { folders: [bar, target], bookmarks: history };
      expect(suggestFolder(seed, data, [])).toBeNull();
      expect(suggestFolder(seed, data, [{ ...taught, folderName: "Studio" }])).toBeNull();
    }
    const source = { ...bar, unmodifiable: "managed" as const };
    expect(suggestFolder(seed, { folders: [source, a], bookmarks: history }, [])).toBeNull();
  });

  it("excludes private, credentialed and non-web inputs and supporting pages", () => {
    const addresses = [
      "https://192.0.2.1",
      "https://name@studio.test",
      "file:///book",
      "javascript:void(0)",
    ];
    const bookmarks = addresses.map((url) => page(a, url, "React"));
    for (const item of bookmarks) {
      expect(
        suggestFolder({ ...item, parentId: bar.id }, { folders, bookmarks: history }, []),
      ).toBeNull();
    }
    expect(suggestFolder({ ...seed, title: "React" }, { folders, bookmarks }, [])).toBeNull();
  });
});

it("does not combine common paths across hosts, even without a runner-up", () => {
  const item = page(bar, "https://potter.example/docs/getting-started/wheels", "Pottery");
  const bookmarks = [
    page(a, "https://lakes.example/docs/getting-started/kicks", "Soccer"),
    page(a, "https://mountain.example/docs/getting-started/books", "Novel"),
  ];
  expect(suggestFolder(item, { folders, bookmarks }, [])).toBeNull();
});

it("requires a margin even when both competing profiles have a keyword match", () => {
  const other = folder("c", "Spare");
  const more = folder("d", "Fourth");
  const item = page(bar, "https://studio.example/", "Aquamarine");
  const bookmarks = [
    { ...page(a, "https://blue.example/a"), folderContext: "aquamarine" },
    { ...page(b, "https://red.example/b"), folderContext: "aquamarine" },
  ];
  for (const rows of [bookmarks, [...bookmarks].reverse()]) {
    expect(
      suggestFolder(item, { folders: [...folders, other, more], bookmarks: rows }, []),
    ).toBeNull();
  }
});

it("keeps save history and learned rules inside the same permanent root", () => {
  const other = folder("2", "Other", { parentId: "0", depth: 0 });
  const siblingRoot = folder("a", "Archive", { parentId: other.id });
  const data = { folders: [bar, other, siblingRoot], bookmarks: history };
  expect(suggestFolder(seed, data, [])).toBeNull();
  expect(suggestFolder(seed, data, [{ ...taught, folderName: siblingRoot.name }])).toBeNull();
});

it("retains a single clear name match with no lexical score", () => {
  const target = folder("c", "News");
  const item = page(bar, "https://culture.example/", "Culture newsletter");
  expect(
    suggestFolder(
      item,
      {
        folders: [...folders, target],
        bookmarks: [page(target, "https://bulletin.test/x", "Daily")],
      },
      [],
    )?.destination,
  ).toBe(target);
});

it("retains corroboration from distinctive hostname terms", () => {
  const item = page(bar, "https://ceramic-studio.example/", "Home");
  const data = {
    folders: [...folders, folder("c", "Archive"), folder("d", "Office")],
    bookmarks: [page(a, "https://museum.test/x", "Ceramic studio")],
  };
  expect(suggestFolder(item, data, [])?.destination).toBe(a);
});

it("does not treat one shared subdomain label as route corroboration", () => {
  const item = page(bar, "https://pottery.hosting.example/docs/getting-started/wheels", "Pottery");
  const data = {
    folders: [...folders, folder("c", "Archive"), folder("d", "Office")],
    bookmarks: [
      page(a, "https://lakes.hosting.example/docs/getting-started/kicks", "Soccer"),
      page(a, "https://mountain.hosting.example/docs/getting-started/books", "Novel"),
    ],
  };
  expect(suggestFolder(item, data, [])).toBeNull();
});
