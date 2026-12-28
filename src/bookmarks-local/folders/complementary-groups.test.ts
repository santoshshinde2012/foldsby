import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { t } from "../../i18n";
import { planCleanup } from "./cleanup-plan";
import { analyzeCleanup, reviewCleanup } from "./cleanup";

type Node = chrome.bookmarks.BookmarkTreeNode;
const folder = (
  id: string,
  title: string,
  children: Node[] = [],
  extra: Partial<Node> = {},
): Node => ({ id, title, children, syncing: false, ...extra });
const link = (id: string, title: string, url: string): Node => ({ id, title, url, syncing: false });
function tree(children: Node[], keywords: Record<string, string> = {}) {
  const root = folder("0", "", [folder("bar", "Bookmarks bar", children)]);
  function connect(parent: Node) {
    for (const child of parent.children ?? []) {
      child.parentId = parent.id;
      connect(child);
    }
  }
  connect(root);
  return { ...projectTree([root]), contexts: new Map(Object.entries(keywords)) };
}
const note = (id: string, name: string, title: string, url: string) =>
  folder(id, name, [link(id + "-link", title, url)]);

const focus = () => note("a", "Focusbox", "A focus timer for tasks", "https://focusbox.test/");
const leave = () => note("b", "Daysoff", "Planning days off", "https://daysoff.test/calendar");
const design = () =>
  note(
    "a",
    "Coder",
    "Dependency injection in constructors",
    "https://coder.test/code/constructors",
  );
const security = () =>
  note("b", "Watch", "Using localStorage with tokens", "https://watch.test/article");
const ads = () => note("a", "Mailchimp", "Overview", "https://mailchimp.com/");
const analytics = () =>
  note("b", "Numbers", "Tracking conversion events", "https://numbers.test/metrics");
const tv = () => note("a", "Network", "Reality show highlights", "https://network.test/review");
const video = () => note("b", "Videojs", "Playback demo", "https://videojs.com/");
const hosted = () => note("a", "Flora", "Welcome", "https://flora.web.app/");
const staging = () => note("b", "Garden", "", "https://garden.staging.example.test/release");

it.each([
  ["Time management", focus, leave, ["Productivity", "Time off"]],
  ["Software engineering", design, security, ["Software design", "Web security"]],
  ["Marketing & analytics", ads, analytics, ["Email marketing", "Web analytics"]],
  ["Video & entertainment", tv, video, ["Entertainment", "Video playback"]],
  ["Web deployments", hosted, staging, ["Hosted apps", "Staging sites"]],
] as const)(
  "offers %s only with independent complementary siblings, keeping both folders intact",
  async (name, first, second, related) => {
    const data = tree([first(), second()]);
    const before = structuredClone(data);
    const rows = await reviewCleanup(data, t);
    expect(rows).toEqual([
      expect.objectContaining({
        kind: "single",
        reason: "broader",
        name,
        source: "a",
        companions: ["b"],
        related,
      }),
    ]);
    expect(await analyzeCleanup(data, t)).toEqual(rows);
    expect(planCleanup(data, rows, new Set(["a"])).operations).toEqual([
      { type: "create", key: "new:a", parentId: "bar", title: name },
      { type: "move", id: "a", parentId: "new:a" },
      { type: "move", id: "b", parentId: "new:a" },
    ]);
    expect(data).toEqual(before);
    for (const separately of [first(), second()]) {
      expect(await reviewCleanup(tree([separately]), t)).toEqual([
        expect.objectContaining({ kind: "semantic" }),
      ]);
    }
  },
);

it("keeps existing subjects, scope boundaries, named projects and prior user choices ahead of a wider collection", async () => {
  const locked = focus();
  locked.children![0]!.unmodifiable = "managed";
  for (const pair of [
    [focus(), { ...leave(), syncing: true }],
    [focus(), folder("p", "Shelf", [leave()])],
    [focus(), leave(), folder("c", "Time-management")],
    [focus(), leave(), folder("c", "Productivity")],
    [folder("p", "Time Management", [focus(), leave()])],
    [focus(), { ...leave(), title: "My leave plan" }],
    [focus(), { ...leave(), unmodifiable: "managed" as const }],
    [focus(), note("b", "Links", "Time tracker", "https://sub.focusbox.test/time")],
    [focus(), note("b", "Links", "Time tracker for React and Vue", "https://planner.test/")],
    [focus(), note("b", "Links", "A focus timer for tasks", "https://planner.test/")],
    [
      focus(),
      note("b", "Links", "Time tracker for tasks", "https://focusbox.test/?utm_source=news"),
    ],
    [locked, leave()],
  ]) {
    expect((await analyzeCleanup(tree(pair), t)).filter((r) => "name" in r)).toEqual([]);
  }
  expect(await analyzeCleanup(tree([focus(), leave()], { b: "keep" }), t)).toEqual([]);
  expect(await analyzeCleanup(tree([focus(), leave()]), t, ["Focusbox"])).toEqual([]);
});

it("requires a matching site name for each deployment without exposing tenant or private route names", async () => {
  for (const a of [
    { ...hosted(), title: "Links" },
    note("a", "Flora", "Home", "https://flora.firebaseapp.com.example.test/"),
    note("a", "Flora", "Welcome", "https://flora.web.app/account/private"),
    note("a", "Flora", "Help", "https://flora.dev.test/"),
  ]) {
    expect(await analyzeCleanup(tree([a, staging()]), t)).toEqual([]);
  }
  const rows = await reviewCleanup(tree([hosted(), staging()]), t);
  expect(JSON.stringify(rows)).not.toMatch(/flora|garden|release|example\.test/i);
});

it("never creates a collection out of a page protected by a conflicting sibling keyword match", async () => {
  const data = tree([focus(), leave(), folder("r", "Morning"), folder("s", "Evening")], {
    r: "focus timer",
    s: "focus timer",
  });
  expect((await analyzeCleanup(data, t)).filter((row) => "name" in row)).toEqual([]);
});

it("can group a named dedicated service without using a redacted route or exporting route tokens", async () => {
  const result = async (route: string, folderName = "Mailchimp", host = "mailchimp.com") =>
    analyzeCleanup(
      tree([note("a", folderName, "Overview", "https://" + host + route), analytics()]),
      t,
    );
  const expected = await result("/");
  expect(expected).toHaveLength(1);
  const privateRoute = "/account/reference-page/shutter?token=example";
  expect(await result(privateRoute)).toEqual(expected);
  expect(JSON.stringify(expected)).not.toMatch(/account|reference|shutter|example/i);
  expect(await result(privateRoute, "Links")).toEqual([]);
  expect(await result(privateRoute, "Mailchimp", "mailchimp.com.sample.test")).toEqual([]);
});

it("keeps clear, specific winners when a second technology is also mentioned", async () => {
  const data = tree([
    note("a", "Guidebook", "Angular component with React", "https://guidebook.test/angular/forms"),
    note("b", "Manual", "Angular directives", "https://manual.test/angular"),
  ]);
  expect(await analyzeCleanup(data, t)).toContainEqual(
    expect.objectContaining({ name: "Angular", source: "a", companions: ["b"] }),
  );
});
