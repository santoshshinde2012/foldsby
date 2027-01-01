import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { mixedGroups, planMixedGroups, validateMixedOperations } from "./mixed-groups";

type Node = chrome.bookmarks.BookmarkTreeNode;
function link(id: string, title: string, url: string): Node {
  return { id, title, url, parentId: "d", syncing: false };
}
const inspect = link("inspect", "Inspect with Chrome Developer Tools", "chrome://inspect/#devices");
const svg = link(
  "svg",
  "export-svg (640×360)",
  "https://preview.editor-sandbox.test/api/export-svg?key=example",
);
const post = link("post", "Building a JavaScript API - DEV", "https://dev.to/author/js-api");
const blog = link(
  "blog",
  "Designing software - Engineering Blog",
  "https://engineering.example.test/blog/software",
);
const profile = link("profile", "Example (@dev_writer) / X", "https://x.com/dev_writer");
const unknown = link("other", "Untitled", "https://example.test/unrelated");
const links = [inspect, svg, post, blog, profile, unknown];
const tools = { parentId: "d", name: "Developer tools & exports", members: ["inspect", "svg"] };
const articles = {
  parentId: "d",
  name: "Articles & community",
  members: ["post", "blog", "profile"],
};
function library(children: Node[] = links, title = "Developer") {
  const dev = { id: "d", title, parentId: "r", syncing: false, children };
  const root = {
    id: "r",
    title: "Other bookmarks",
    parentId: "0",
    syncing: false,
    children: [dev],
  };
  return {
    ...projectTree([{ id: "0", title: "", syncing: false, children: [root] }]),
    contexts: new Map<string, string>(),
  };
}

it("groups remaining developer resources with independent route and title evidence", () => {
  for (const name of ["Developer", "dev", "Developer platforms & repositories"]) {
    const data = library(links, name);
    const before = structuredClone(data);
    expect(mixedGroups(data, [])).toEqual([tools, articles]);
    expect(data).toEqual(before);
    expect(mixedGroups(data, ["Articles & community"])).toEqual([tools]);
    data.contexts.set("d", "protected");
    expect(mixedGroups(data, [])).toEqual([]);
  }
  for (const name of ["Learn", "Inbox", "Private work", "Other"]) {
    expect(mixedGroups(library(links, name), [])).toEqual([]);
  }
});

it("preserves repeated subjects first, even when individual links also look like articles", () => {
  const guides = [
    link("a", "API tutorial", "https://developer.example.test/blog/arrays"),
    link("b", "API guide", "https://docs.example.test/articles/sets"),
  ];
  const groups = mixedGroups(library([...links, ...guides]), []);
  expect(groups).toEqual([
    { parentId: "d", name: "Developer platforms", members: ["a", "b"] },
    tools,
    articles,
  ]);
});

it("also recognizes a web editor and needs two different article routes", () => {
  const editor = link("editor", "CodePen - Animation", "https://codepen.io/studio/pen/demo");
  expect(mixedGroups(library([editor, svg, post, blog, unknown]), [])).toEqual([
    { ...tools, members: ["editor", "svg"] },
    { ...articles, members: ["post", "blog"] },
  ]);
  const copy = { ...blog, id: "second", url: blog.url + "#section" };
  expect(mixedGroups(library([editor, svg, blog, copy, unknown]), [])).toEqual([]);
});

it("rejects unsupported pages, copies, private evidence and misleading titles", () => {
  const decoys = [
    link("a", "Chrome Developer Tools", "chrome://settings/"),
    link("b", "Chrome Developer Tools", "chrome://inspect/?target=example"),
    link("c", "export-svg (640×360)", "https://files.example.test/api/export-svg"),
    link("d1", "export-jpg (640×360)", "https://p.dev-sandbox.test/api/export-svg"),
    link("e", "Data engineering blog", "https://example.test/login/blog/example"),
    link("f", "AI Blog", "https://127.0.0.1/blog/a"),
    link("g", "Example (@dev_writer) / X", "https://x.com/unrelated"),
    link("h", "Example (@dev_writer) / X", "https://x.com.evil.test/dev_writer"),
    link("i", "Engineering blog", "https://user:pass@blog.example.test/blog/one"),
    link("j", "Weekly newsletter", "https://example.test/blog/page?title=JavaScript"),
    link("k", "X (@dev_writer) / X", "https://x.com/dev_writer/status/3"),
  ];
  for (const decoy of decoys) {
    const data = library([...links, decoy]);
    for (const b of data.bookmarks) {
      b.note = "Developer tools";
      b.tags = ["Engineering"];
      b.pageMeta = "JavaScript";
      b.folderContext = "developer";
    }
    expect(
      mixedGroups(data, [])
        .filter((g) => g.name === tools.name || g.name === articles.name)
        .flatMap((g) => g.members),
      decoy.id,
    ).not.toContain(decoy.id);
  }
  const annotated = library();
  for (const b of annotated.bookmarks) {
    b.note = "React tutorial";
    b.tags = ["React"];
    b.folderContext = "software";
    b.pageMeta = "developer tools";
  }
  expect(mixedGroups(annotated, [])).toEqual([tools, articles]);
  for (const copy of [
    { ...inspect, id: "copy", url: "chrome://inspect/" },
    { ...svg, id: "copy", url: svg.url + "&utm_source=copy" },
    { ...svg, id: "locked", unmodifiable: "managed" as const },
  ])
    expect(mixedGroups(library([...links, copy]), [])).toEqual([]);
});

it("requires supporting resources and rejects stale or overlapping approvals", () => {
  const data = library();
  const plan = planMixedGroups(data, [tools, articles]);
  expect(mixedGroups(library([inspect, svg, post, profile, unknown]), [])).toEqual([]);
  const changed = library(links.map((n) => (n === profile ? { ...n, title: "Home" } : n)));
  expect(() => validateMixedOperations(changed, plan.operations, [])).toThrow("stale");
  expect(() => validateMixedOperations(data, plan.operations, ["Developer"])).toThrow("stale");
  expect(() => planMixedGroups(data, [{ ...tools, members: ["inspect", "other"] }])).toThrow(
    "stale",
  );
  expect(mixedGroups(library([inspect, svg, profile, unknown]), [])).toEqual([]);
  expect(
    mixedGroups(
      library([
        ...links,
        {
          id: "existing",
          parentId: "d",
          syncing: false,
          title: "ARTICLES & community",
          children: [],
        },
      ]),
      [],
    ),
  ).toEqual([tools]);
});
