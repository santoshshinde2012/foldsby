import { describe, expect, it } from "vitest";
import { runBookmarkAssistant, runBookmarkAssistantCooperatively } from "./assistant";
import { type ManagerFolder } from "../lib/bookmarks/manager";
import { type ManagerBookmark } from "../lib/bookmarks/search";

function folder(id: string, name: string, parentId = "1"): ManagerFolder {
  return {
    id,
    name,
    parentId,
    depth: parentId === "0" ? 0 : 1,
    path: name,
    count: 0,
    totalCount: 0,
  };
}
const root = folder("1", "Bar", "0");
const inbox = folder("i", "Inbox");
const target = folder("a", "Amber");
const folders = [root, inbox, target];
const request = { skill: "filing" as const, goal: "", scopeFolderId: null };

function page(
  id: string,
  parent: ManagerFolder,
  title: string,
  host = "studio.test",
): ManagerBookmark {
  return {
    id,
    title,
    host,
    url: "https://" + host + "/" + id,
    dateAdded: 0,
    parentId: parent.id,
    folderName: parent.name,
    folderPath: parent.path,
  };
}

describe("filing review", () => {
  const probe = page("p", inbox, "Pottery");
  const stationary = page("stay", inbox, "Saved journal", "journal.example");
  const supporting = [page("x", target, "Wheels"), page("y", target, "Clay")];
  const others = Array.from({ length: 8 }, (_, i) =>
    page("o" + i, inbox, "Item " + i, "site" + i + ".example"),
  );
  const bookmarks = [probe, ...others, ...supporting];

  it("keeps the same distinct-page evidence across checkpoints, filters and folder scopes", async () => {
    for (const rows of [bookmarks, [...bookmarks].reverse()]) {
      for (const q of [request, { ...request, goal: "Pottery", scopeFolderId: inbox.id }]) {
        const data = { folders, bookmarks: rows };
        const report = await runBookmarkAssistantCooperatively(data, q, [], async () => true);
        expect(report).toMatchObject({
          matchCount: 1,
          recommendations: [{ bookmark: probe, destination: target }],
        });
        expect(report).toEqual(runBookmarkAssistant(data, q));
      }
    }
  });

  it("does not force a name match after a divided vote or across a sync boundary", () => {
    const alternative = folder("b", "Blue");
    const item = { ...probe, title: "Amber" };
    const split = [
      item,
      ...supporting,
      page("m", alternative, "Glass"),
      page("n", alternative, "Art"),
    ];
    const data = { folders: [...folders, alternative], bookmarks: [...split, stationary] };
    expect(
      runBookmarkAssistant(data, { ...request, goal: "Amber", scopeFolderId: inbox.id }),
    ).toMatchObject({ matchCount: 0 });
    expect(
      runBookmarkAssistant(
        { folders: [root, inbox, { ...target, syncing: true }], bookmarks: [item, stationary] },
        request,
      ),
    ).toMatchObject({ matchCount: 0 });
  });

  it("keeps learned choices, evidence and names inside the same root", () => {
    const secondRoot = folder("2", "Other", "0");
    const foreign = { ...target, parentId: secondRoot.id };
    const rules = [
      {
        scope: "host" as const,
        key: probe.host,
        folderName: target.name,
        hits: 1,
        misses: 0,
        taught: true,
        lastUsed: 1,
      },
    ];
    const q = { ...request, scopeFolderId: inbox.id };
    expect(
      runBookmarkAssistant({ folders, bookmarks: [probe, stationary] }, q, rules),
    ).toMatchObject({
      recommendations: [{ destination: target, basis: "learned" }],
    });
    const data = {
      folders: [root, inbox, secondRoot, foreign],
      bookmarks: [{ ...probe, title: target.name }, stationary, ...supporting],
    };
    expect(runBookmarkAssistant(data, q, rules)).toMatchObject({ matchCount: 0 });
    expect(runBookmarkAssistant(data, q)).toMatchObject({ matchCount: 0 });
  });

  it("requires a full context phrase for filing and treats inherited lines independently", () => {
    const keyword = {
      ...page("s", target, "Welcome", "x.test"),
      folderContext: "pottery wheel, stoneware\nclay firing",
    };
    const q = { ...request, scopeFolderId: inbox.id };
    const check = (title: string) =>
      runBookmarkAssistant({ folders, bookmarks: [{ ...probe, title }, stationary, keyword] }, q)
        .matchCount;
    expect(check("Pottery")).toBe(0);
    expect(check("Pottery wheel")).toBe(1);
    expect(check("Stoneware")).toBe(1);
    expect(check("Clay firing")).toBe(1);
  });

  it("only uses declared keywords if they identify one folder", () => {
    const alt = folder("b", "Blue");
    const keywords = { ...page("s", target, "Test", "x.test"), folderContext: "pottery" };
    const q = { ...request, scopeFolderId: inbox.id };
    const data = { folders: [...folders, alt], bookmarks: [probe, stationary, keywords] };
    expect(runBookmarkAssistant(data, q)).toMatchObject({
      recommendations: [{ destination: target }],
    });
    data.bookmarks.push({ ...keywords, id: "k", parentId: alt.id });
    expect(runBookmarkAssistant(data, q)).toMatchObject({ matchCount: 0 });
  });

  it("ignores tracked copies of a page and does not guess between repeated names", () => {
    const tracked = { ...supporting[0]!, id: "copy", url: supporting[0]!.url + "?utm_source=copy" };
    const data = { folders, bookmarks: [probe, stationary, supporting[0]!, tracked] };
    expect(runBookmarkAssistant(data, request)).toMatchObject({ matchCount: 0 });
    expect(
      runBookmarkAssistant(
        {
          folders: [...folders, folder("b", "Amber")],
          bookmarks: [{ ...probe, title: "Amber" }, stationary],
        },
        request,
      ),
    ).toMatchObject({ matchCount: 0 });
  });

  it("can still identify an empty React folder from a title", () => {
    const react = folder("r", "React");
    const item = page("react/hooks", inbox, "React hooks guide", "reference.test");
    const copy = { ...item, id: "copy", title: "Saved copy", url: item.url + "?utm_source=email" };
    const route = { ...item, id: "route", title: "Separate fragment", url: item.url + "#routing" };
    const related = page("rendering", inbox, "Hooks and rendering", "components.test");
    expect(
      runBookmarkAssistant(
        { folders: [...folders, react], bookmarks: [item, copy, route, related] },
        request,
      ),
    ).toMatchObject({
      recommendations: expect.arrayContaining([
        expect.objectContaining({ bookmark: item, destination: react }),
      ]),
    });
  });

  it("cancels large scans during indexing even with a single matching row", async () => {
    let checks = 0;
    const data = {
      folders,
      bookmarks: [
        probe,
        ...Array.from({ length: 400 }, (_, i) =>
          page("u" + i, inbox, "Other", "site" + i + ".test"),
        ),
      ],
    };
    const result = await runBookmarkAssistantCooperatively(
      data,
      { ...request, goal: "Pottery" },
      [],
      async () => ++checks < 2,
    );
    expect(result).toBeNull();
    expect(checks).toBe(2);
  });
});

it("preserves learned matches beyond the history cap while detecting duplicate names anywhere", () => {
  const data = {
    folders: [
      root,
      inbox,
      target,
      ...Array.from({ length: 10000 }, (_, i) => folder("f" + i, "Holder " + i)),
    ],
    bookmarks: [
      page("new", inbox, "Saved link"),
      page("stay", inbox, "Saved journal", "journal.example"),
    ],
  };
  const rules = [
    {
      scope: "host" as const,
      key: "studio.test",
      folderName: target.name,
      hits: 1,
      misses: 0,
      taught: true,
      lastUsed: 1,
    },
  ];
  expect(runBookmarkAssistant(data, request, rules)).toMatchObject({
    partial: true,
    matchCount: 1,
    recommendations: [{ destination: target }],
  });
  data.folders.push(folder("last", "AMBER"));
  expect(runBookmarkAssistant(data, request, rules)).toMatchObject({
    partial: true,
    matchCount: 0,
  });
});

describe("preserving bookmarks under each filing source", () => {
  const rule = {
    scope: "host" as const,
    key: "studio.test",
    folderName: target.name,
    hits: 1,
    misses: 0,
    taught: true,
    lastUsed: 1,
  };
  const ceramic = folder("clay", "Ceramics");
  const branches = [root, ceramic, target];
  const retained = page("w", ceramic, "Ceramics wheel");
  const offered = page("b", ceramic, "Summer hike");
  const ids = (bookmarks: ManagerBookmark[], all = branches, goal = "") => {
    const report = runBookmarkAssistant({ folders: all, bookmarks }, { ...request, goal }, [rule]);
    if (report.skill !== "filing") throw new Error("filing");
    return report.recommendations.map((r) => r.bookmark.id);
  };

  it("preserves the last bookmark in a custom folder, including with an empty subfolder", () => {
    expect(ids([offered])).toEqual([]);
    const empty = { ...folder("e", "Empty", ceramic.id), depth: 2 };
    expect(ids([offered], [...branches, empty])).toEqual([]);
    expect(ids([offered], [root, { ...ceramic, count: 9, totalCount: 9 }, target])).toEqual([]);
    expect(ids([offered, { ...offered }])).toEqual([]);
    expect(ids([page("a", root, "Loose bookmark")])).toEqual(["a"]);
  });

  it("treats a move into the source's own nested folder as staying in its subtree", () => {
    const child = { ...folder("c", "Below", ceramic.id), depth: 2 };
    const nested = { ...target, depth: 3, parentId: child.id };
    expect(ids([offered], [root, ceramic, child, nested])).toEqual([offered.id]);
  });

  it("lets an ancestor rely on a populated descendant, even when it is outside a filter", () => {
    const child = { ...folder("c", "Below", ceramic.id), depth: 2 };
    const grand = { ...folder("d", "Buckets", child.id), depth: 3 };
    const nested = page("n", grand, "Blue");
    const all = [...branches, child, grand];
    expect(ids([offered, nested], all)).toEqual([offered.id]);
    expect(ids([offered, nested], all, "Summer")).toEqual([offered.id]);
    expect(ids([offered, nested], all, "Blue")).toEqual([]);
    expect(ids([offered, { ...nested, url: "file:///archive" }], all)).toEqual([offered.id]);
  });

  it("keeps the best fit under reordering or complementary filters, and withholds tied choices", () => {
    for (const rows of [
      [offered, retained],
      [retained, offered],
    ]) {
      expect(ids(rows)).toEqual([offered.id]);
      expect(ids(rows, branches, "wheel")).toEqual([]);
      expect(ids(rows, branches, "hike")).toEqual([offered.id]);
    }
    const tied = page("t", ceramic, "Ceramics kiln");
    expect(ids([offered, retained, tied])).toEqual([offered.id]);
    expect(ids([retained, tied], branches, "kiln")).toEqual([]);
    expect(ids([offered, page("z", ceramic, "Different")])).toEqual([]);
  });

  it("does not suppress unrelated moves when an ineligible or unmatched page already stays", () => {
    const stationary = page("s", ceramic, "Local", "unrelated.example");
    for (const url of [stationary.url, "file:///local"]) {
      expect(ids([retained, offered, { ...stationary, url }]).sort()).toEqual(["b", "w"]);
    }
  });

  it("retains one stable native ID before counting, yielding or truncating results", async () => {
    const bookmarks = [
      retained,
      ...Array.from({ length: 130 }, (_, i) => page("p" + i, ceramic, "Item " + i)),
    ];
    const report = await runBookmarkAssistantCooperatively(
      { folders: branches, bookmarks },
      request,
      [rule],
      async () => true,
    );
    expect(report?.matchCount).toBe(130);
    expect(ids(bookmarks)).toHaveLength(20);
    expect(ids(bookmarks)).not.toContain(retained.id);
    expect(ids(bookmarks, branches, "wheel")).toEqual([]);
    expect(ids([{ ...offered, url: retained.url }, retained])).toEqual([offered.id]);
  });
});

it("skips a source split by the review cap without hiding permanent-root matches", () => {
  const loose = page("loose", root, "Amber");
  const first = page("first", inbox, "Amber");
  const last = page("last", inbox, "Something else", "outside.example");
  const data = {
    folders,
    bookmarks: [
      loose,
      first,
      ...Array.from({ length: 49_998 }, (_, i) => ({
        ...loose,
        id: "hidden" + i,
        url: "file:///local",
      })),
      last,
    ],
  };
  expect(runBookmarkAssistant(data, request)).toMatchObject({
    partial: true,
    examined: 50_000,
    matchCount: 1,
    recommendations: [{ bookmark: loose }],
  });
  expect(runBookmarkAssistant(data, { ...request, scopeFolderId: inbox.id })).toMatchObject({
    partial: true,
    examined: 2,
    matchCount: 1,
    recommendations: [{ bookmark: first }],
  });
});
