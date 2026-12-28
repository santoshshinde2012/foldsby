import { describe, expect, it } from "vitest";
import { runBookmarkAssistant, runBookmarkAssistantCooperatively } from "./assistant";
import { type ManagerFolder } from "./manager";
import { type ManagerBookmark } from "./search";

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
    const data = { folders: [...folders, alternative], bookmarks: split };
    expect(
      runBookmarkAssistant(data, { ...request, goal: "Amber", scopeFolderId: inbox.id }),
    ).toMatchObject({ matchCount: 0 });
    expect(
      runBookmarkAssistant(
        { folders: [root, inbox, { ...target, syncing: true }], bookmarks: [item] },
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
    expect(runBookmarkAssistant({ folders, bookmarks: [probe] }, q, rules)).toMatchObject({
      recommendations: [{ destination: target, basis: "learned" }],
    });
    const data = {
      folders: [root, inbox, secondRoot, foreign],
      bookmarks: [{ ...probe, title: target.name }, ...supporting],
    };
    expect(runBookmarkAssistant(data, q, rules)).toMatchObject({ matchCount: 0 });
    expect(runBookmarkAssistant(data, q)).toMatchObject({ matchCount: 0 });
  });

  it("only uses declared keywords if they identify one folder", () => {
    const alt = folder("b", "Blue");
    const keywords = { ...page("s", target, "Test", "x.test"), folderContext: "pottery" };
    const q = { ...request, scopeFolderId: inbox.id };
    const data = { folders: [...folders, alt], bookmarks: [probe, keywords] };
    expect(runBookmarkAssistant(data, q)).toMatchObject({
      recommendations: [{ destination: target }],
    });
    data.bookmarks.push({ ...keywords, id: "k", parentId: alt.id });
    expect(runBookmarkAssistant(data, q)).toMatchObject({ matchCount: 0 });
  });

  it("ignores tracked copies of a page and does not guess between repeated names", () => {
    const tracked = { ...supporting[0]!, id: "copy", url: supporting[0]!.url + "?utm_source=copy" };
    const data = { folders, bookmarks: [probe, supporting[0]!, tracked] };
    expect(runBookmarkAssistant(data, request)).toMatchObject({ matchCount: 0 });
    expect(
      runBookmarkAssistant(
        { folders: [...folders, folder("b", "Amber")], bookmarks: [{ ...probe, title: "Amber" }] },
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
    bookmarks: [page("new", inbox, "Saved link")],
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
