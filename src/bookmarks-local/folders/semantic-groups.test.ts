import { expect, it } from "vitest";
import { t } from "../../i18n";
import { projectTree } from "../../lib/bookmarks/manager";
import { reviewCleanup } from "./cleanup";
import { planCleanup } from "./cleanup-plan";

type Node = chrome.bookmarks.BookmarkTreeNode;
const folder = (id: string, title: string, children: Node[] = []): Node => ({
  id,
  title,
  children,
  syncing: false,
});
function item(id: string, host: string, title: string, name = "Links", path = "") {
  return folder(id, name, [
    { id: id + "-page", title, url: "https://" + host + "/" + path, syncing: false },
  ]);
}
function library(children: Node[], contexts: Record<string, string> = {}) {
  const root = folder("0", "", [folder("bar", "Bookmarks bar", children)]);
  function visit(node: Node) {
    for (const child of node.children ?? []) {
      child.parentId = node.id;
      visit(child);
    }
  }
  visit(root);
  return { ...projectTree([root]), contexts: new Map(Object.entries(contexts)) };
}
const visualization = () => item("a", "plotly.com", "Welcome", "Plotly");
const science = () => item("b", "academy.test", "Exploring datasets with pandas", "Academy");
const storage = () => item("s", "drive.test", "Google Drive", "Drive");
const files = () => item("f", "files.test", "Proton Drive", "Files");
const protocol = () =>
  item("h", "protocol.test", "HTTP response headers", "Protocol", "http/status");
const json = () => item("j", "jsonlint.com", "Welcome", "Jsonlint");

it.each([
  ["Cloud storage", storage, files],
  ["Data science & visualization", science, visualization],
  ["APIs & HTTP", protocol, json],
] as const)(
  "wraps supported %s siblings without moving pages or repeating a topic card",
  async (name, first, second) => {
    const a = first(),
      b = second();
    const data = library([a, b]);
    const before = structuredClone(data);
    const rows = await reviewCleanup(data, t);
    expect(rows).toEqual([expect.objectContaining({ name, source: a.id, companions: [b.id] })]);
    expect(planCleanup(data, rows, new Set()).operations).toEqual([]);
    expect(planCleanup(data, rows, new Set([a.id])).operations).toEqual([
      { type: "create", key: "new:" + a.id, parentId: "bar", title: name },
      { type: "move", id: a.id, parentId: "new:" + a.id },
      { type: "move", id: b.id, parentId: "new:" + a.id },
    ]);
    expect(data).toEqual(before);
  },
);
it("requires independent sites, a common writable parent and clear evidence for a semantic collection", async () => {
  const a = storage(),
    b = files();
  for (const example of [
    library([a, { ...b, syncing: true }]),
    library([storage(), folder("parent", "Shelf", [files()])]),
    library([storage(), { ...files(), unmodifiable: "managed" as const }]),
    library([storage(), item("f", "assets.drive.test", "Proton Drive", "Assets")]),
    library([storage(), item("f", "files.test", "Proton Drive", "Custom reading")]),
    library([storage(), item("f", "files.test", "Proton Drive", "Files", "account/private")]),
    library([storage(), files(), folder("other", "Cloud storage")]),
    library([storage(), files()], { s: "Keep here" }),
    library([storage(), item("f", "files.test", "Proton Drive React and Vue", "Files")]),
    library([storage(), folder("f", "Files", [...files().children!, folder("nested", "Notes")])]),
    library([protocol(), item("j", "jsonlint.com.other.test", "Welcome", "Jsonlint")]),
  ]) {
    expect((await reviewCleanup(example, t)).filter((r) => "name" in r)).toEqual([]);
  }
  expect(
    (await reviewCleanup(library([storage(), files()]), t, ["Drive"])).filter((r) => "name" in r),
  ).toEqual([]);
});

it("extends a confirmed sibling collection once and never duplicates an existing folder", async () => {
  const pages = () => [
    item("first", "vue.test", "Vue components", "Vue"),
    item("second", "react.test", "React forms", "React"),
    item("third", "caniuse.com", "Browser support", "Caniuse"),
  ];
  const data = library(pages());
  const rows = await reviewCleanup(data, t);
  expect(rows).toEqual([
    expect.objectContaining({
      name: "Front End",
      source: "first",
      companions: ["second", "third"],
    }),
  ]);
  expect(
    (await reviewCleanup(library([...pages(), folder("existing", "Frontend")]), t)).some(
      (r) => "name" in r,
    ),
  ).toBe(false);
});

it("keeps an independently named subject folder intact when a corroborated sibling shares its collection", async () => {
  const js = () =>
    item("js", "samples.test", "JavaScript examples", "JavaScript examples", "javascript/intro");
  const web = () => item("web", "learn.test", "Web development", "Learn", "web-development");
  const data = library([js(), web()]);
  const rows = await reviewCleanup(data, t);
  expect(rows).toEqual([
    expect.objectContaining({
      name: "Web development",
      related: ["JavaScript", "Web development"],
      source: "js",
      companions: ["web"],
    }),
  ]);
  expect(planCleanup(data, rows, new Set(["js"])).operations.map((op) => op.type)).toEqual([
    "create",
    "move",
    "move",
  ]);
  for (const alternative of [
    library([{ ...js(), title: "Personal projects" }, web()]),
    library([{ ...js(), title: "My study notes" }, web()]),
    library([js(), web(), folder("r", "Web development")]),
    library([folder("p", "Shelf", [js(), web()])], { p: "Keep this structure" }),
    library([js(), web(), folder("r", "Morning"), folder("s", "Evening")], {
      r: "javascript examples",
      s: "javascript examples",
    }),
    library([js(), web(), item("dup", "samples.test", "Copy", "Links", "javascript/intro")]),
  ])
    expect((await reviewCleanup(alternative, t)).some((row) => "name" in row)).toBe(false);
  for (const learned of [["Web development"], ["JavaScript examples"]])
    expect((await reviewCleanup(data, t, learned)).some((row) => "name" in row)).toBe(false);
});
it("recognizes an official app prefix when grouping chat services but rejects lookalikes and unrelated labels", async () => {
  const team = () => item("a", "workspace.slack.com", "Channel", "Workspace", "archives/releases");
  const chat = (host = "app.discord.com", name = "Discord") =>
    item("b", host, "Chat", name, "account/private");
  const rows = await reviewCleanup(library([team(), chat()]), t);
  expect(rows).toEqual([
    expect.objectContaining({ name: "Team chat", source: "a", companions: ["b"] }),
  ]);
  expect(JSON.stringify(rows)).not.toMatch(/private|releases|workspace/i);
  for (const alt of [
    chat("app.discord.com.attacker.test"),
    chat("app.discord.com", "Links"),
    chat("app.slack.com", "Slack"),
  ])
    expect((await reviewCleanup(library([team(), alt]), t)).some((row) => "name" in row)).toBe(
      false,
    );
});
it("groups technical questions with developer references, but never isolated sources", async () => {
  const resources = [
    item("a", "superuser.com", "Welcome", "Superuser"),
    item("b", "meta.test", "Open graph metadata", "Meta", "opengraph"),
  ];
  expect(await reviewCleanup(library(resources), t)).toContainEqual(
    expect.objectContaining({ name: "Developer reference", source: "a", companions: ["b"] }),
  );
  expect(await reviewCleanup(library([resources[0]!]), t)).toEqual([
    expect.objectContaining({ kind: "semantic" }),
  ]);
});

it("accepts exact numbered terms in the offline vocabulary and rejects arbitrary project numbers", async () => {
  const web = item("web", "webpack.learn.test", "Samples", "Webpack", "tutorial");
  const pair = (term: string) =>
    library([item("js", term + "-javascript.test", "JavaScript guide", term), web]);
  expect(await reviewCleanup(pair("es6"), t)).toContainEqual(
    expect.objectContaining({ name: "Web development", source: "js", companions: ["web"] }),
  );
  expect((await reviewCleanup(pair("js7"), t)).some((r) => "name" in r)).toBe(false);
});
it("accepts a singular label for a verified plural service on a private route", async () => {
  const team = item("a", "workspace.slack.com", "Channel", "Workspace", "archives/releases");
  const chat = item("b", "teams.microsoft.com", "Meeting", "Team", "account/private");
  const other = item("c", "hangouts.google.com", "Meeting", "Hangout", "account/private");
  expect(await reviewCleanup(library([team, other]), t)).toContainEqual(
    expect.objectContaining({ name: "Team chat", source: "a", companions: ["c"] }),
  );
  expect((await reviewCleanup(library([team, chat]), t)).some((r) => "name" in r)).toBe(false);
});
