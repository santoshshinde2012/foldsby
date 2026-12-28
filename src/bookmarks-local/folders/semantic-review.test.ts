import { expect, it } from "vitest";
import { t } from "../../i18n";
import { projectTree } from "../../lib/bookmarks/manager";
import { analyzeCleanup, reviewCleanup } from "./cleanup";

type Node = chrome.bookmarks.BookmarkTreeNode;
const folder = (id: string, title: string, children: Node[], extra: Partial<Node> = {}): Node => ({
  id,
  title,
  children,
  syncing: false,
  ...extra,
});
const link = (id: string, title: string, url = "https://studio.test/" + id): Node => ({
  id,
  title,
  url,
  syncing: false,
});
const item = (title: string, url = "https://studio.test/one", name = "Links") =>
  folder("x", name, [link("p", title, url)]);
function library(children: Node[], context: Record<string, string> = {}) {
  const root = folder("0", "", [folder("bar", "Bookmarks bar", children)]);
  function connect(parent: Node) {
    for (const child of parent.children ?? []) {
      child.parentId = parent.id;
      connect(child);
    }
  }
  connect(root);
  return { ...projectTree([root]), contexts: new Map(Object.entries(context)) };
}
async function topics(data: ReturnType<typeof library>, learned: string[] = []) {
  const rows = await reviewCleanup(data, t, learned);
  return rows.filter((r) => r.kind === "semantic");
}

it("classifies a single page by related concepts without proposing a new folder or disclosing text", async () => {
  const data = library([
    item("Aperture and shutter speed", "https://studio.test/lens/exposure?id=private"),
  ]);
  const original = structuredClone(data);
  const rows = await topics(data);
  expect(rows).toEqual([
    {
      kind: "semantic",
      reason: "related",
      topic: "Photography",
      source: "x",
      clues: expect.arrayContaining(["title", "path"]),
    },
  ]);
  expect(JSON.stringify(rows)).not.toMatch(/studio|lens|aperture|private/i);
  expect(await analyzeCleanup(data, t)).toEqual([]);
  expect(await topics(data)).toEqual(rows);
  expect(data).toEqual(original);
});
it.each([
  ["Schema design and relational query tuning", "Databases"],
  ["Choosing a typeface for headings and kerning", "Typography"],
  ["Kubernetes deployment guide", "Kubernetes"],
  ["Ubuntu installation notes", "Linux"],
])("groups %s with its subject without needing a sibling", async (title, subject) => {
  const [row] = await topics(library([item(title)]));
  expect(row?.topic).toBe(subject);
});
it("does not force a category from repeated boilerplate, one ambiguous word, or two conflicting topics", async () => {
  for (const title of [
    "Welcome home",
    "Shutter shutter shutter",
    "React or Vue",
    "About the app",
    "Dashboard",
    "New tab",
  ]) {
    const rows = await topics(library([item(title)]));
    expect(
      rows.every((r) => r.topic === undefined),
      title,
    ).toBe(true);
  }
});
it("never reads secret material or guesses topics from a route alone", async () => {
  for (const url of [
    "https://studio.test/?q=shutter+lens#angular",
    "https://studio.test/reset/kerning/typeface",
    "https://studio.test/react/intro",
    "https://studio.test/account/shutter/lens",
  ]) {
    const data = library([item("Home", url)]);
    data.bookmarks[0]!.note = "Shutter lens photography";
    expect((await topics(data))[0]?.topic).toBeUndefined();
  }
});
it("learns a new association from recurring, distinct sibling pages within a named collection", async () => {
  const x = item("Kingfisher hide locations", "https://other.test/kingfisher-hide", "Nature");
  const shelf = folder("y", "Photography", [
    link("a", "Kingfisher hide fieldwork", "https://a.test/birdwatching"),
    link("b", "Morning kingfisher hide", "https://b.test/birds"),
  ]);
  const result = await topics(library([x, shelf]));
  expect(result).toContainEqual(
    expect.objectContaining({
      source: "x",
      topic: "Photography",
      reason: "recurring",
      clues: expect.arrayContaining(["library"]),
    }),
  );
  for (const unrelated of [
    folder("z", "Other", [shelf]),
    { ...shelf, syncing: true },
    { ...shelf, unmodifiable: "managed" as const },
  ]) {
    expect(
      (await topics(library([x, unrelated]))).find((r) => r.source === "x")?.topic,
    ).toBeUndefined();
  }
  shelf.children![1]!.url = "https://a.test/birdwatching?utm_source=mail";
  expect((await topics(library([x, shelf]))).find((r) => r.source === "x")?.topic).toBeUndefined();
});
it("does not use a copy of the source or conflicted neighboring collections as independent votes", async () => {
  const x = item("Kingfisher hide");
  const examples = (id: string, title: string) =>
    folder(id, title, [link(id + "1", "Kingfisher hide"), link(id + "2", "Kingfisher hide")]);
  const a = examples("a", "Photography");
  const b = examples("b", "Travel");
  expect((await topics(library([x, a, b]))).find((r) => r.source === "x")?.topic).toBeUndefined();
  a.children![0]!.url = x.children![0]!.url!;
  expect((await topics(library([x, a]))).find((r) => r.source === "x")?.topic).toBeUndefined();
});
it("respects managed, private, learned and explicitly tagged folders and folders with children", async () => {
  const x = item("Kerning and typeface");
  for (const data of [
    library([x], { x: "keep" }),
    library([{ ...x, unmodifiable: "managed" }]),
    library([item("Lens and shutter", "http://127.0.0.1/a")]),
    library([{ ...x, children: [...x.children!, folder("y", "Sub", [])] }]),
    library([item("Login", "https://user:pass@studio.test/lens")]),
  ]) {
    expect(await topics(data)).toEqual([]);
  }
  expect(await topics(library([x]), ["Links"])).toEqual([]);
});
it("cannot add a topic row for a source already assigned to a move or collection", async () => {
  const data = library([
    item("React effects", "https://a.test/react", "Alpha"),
    folder("b", "Beta", [link("p2", "React state", "https://beta.test/react")]),
  ]);
  data.bookmarks[0]!.url = "https://alpha.test/react";
  const rows = await reviewCleanup(data, t);
  expect(rows.some((r) => r.kind === "single")).toBe(true);
  expect(rows.filter((r) => r.kind === "semantic")).toEqual([]);
  expect(rows).toEqual(await analyzeCleanup(data, t));
});

it.each([
  ["Time tracker for freelancers", "https://workspace.test", "Time tracking"],
  ["Rental agreement checklist", "https://housing.test", "Renting"],
  ["Booking a hotel room", "https://example.test", "Travel"],
  ["Google Drive for desktop", "https://help.test", "Cloud storage"],
  ["Comparing conversion events in analytics", "https://read.test", "Web analytics"],
  ["Jira issue triage", "https://issues.test", "Project management"],
  ["GitLab repository workflow", "https://code.test", "Code repositories"],
  ["GitHub", "https://github.com", "Code repositories"],
  ["A whiteboard", "https://excalidraw.com", "Diagramming"],
  ["General", "https://workspace.slack.com/archives/team", "Team chat"],
  ["Working with Vagrant", "https://guides.test/vagrant", "Virtualization"],
  ["Open Graph protocol", "https://protocol.test", "Web metadata"],
  ["Build a plugin", "https://widgets.test/docs/start", "Developer tools"],
  ["Creating a CLI", "https://developer.tools.test/first", "Developer tools"],
  ["Headers", "https://http.test/protocol", "HTTP"],
  ["Recipe videos, food and travel", "https://home.test", "Recipes"],
  ["Developing social apps", "https://book.test/twitter", "Social media"],
  ["Introduction", "https://webpack.github.io/docs/tutorial", "Web development"],
])("combines local evidence for %s", async (title, url, topic) => {
  const [r] = await topics(library([item(title, url)]));
  expect(r?.topic).toBe(topic);
  expect(r?.clues.length).toBeGreaterThan(0);
});

it.each([
  ["Welcome", "https://workspace.slack.com/"],
  ["Messages", "https://slack.com.phishing.test/messages"],
  ["Home", "https://code.test/github/gitlab"],
  ["Shutter speed and exposure | GitHub", "https://github.com/owner/gallery", "Photography"],
  ["General", "https://excalidraw.com.example.test/"],
  ["Annual report", "https://portal.test/rental/agreement"],
  ["Time to go", "https://portal.test/tracker"],
  ["Open Graph", "https://portal.test/"],
])(
  "does not promote a weak activity or spoofed service from %s at %s",
  async (title, url, topic?: string) => {
    expect((await topics(library([item(title, url)])))[0]?.topic).toBe(topic);
  },
);

it.each([
  ["Playback demo", "https://videojs.com/", "Video playback"],
  ["Introduction", "https://getbem.com/", "Front End"],
  ["Getting started", "https://play.google.com/store/apps", "Mobile"],
])(
  "matches the dedicated public website at %s %s without opening the page",
  async (title, url, topic) => {
    const result = await topics(library([item(title, url)]));
    expect(result[0]).toMatchObject({
      topic,
      reason: "service",
      clues: expect.arrayContaining(["host"]),
    });
  },
);

it("reinforces a relevant term from a parent keyword, without assigning that topic to every child", async () => {
  const scan = (title: string, tag: string) =>
    topics(library([folder("p", "Books", [item(title)])], { p: tag }));
  expect((await scan("Shutter speed", "Photography"))[0]).toMatchObject({
    topic: "Photography",
    clues: ["title", "keyword"],
  });
  expect((await scan("Shutter speed", "Travel"))[0]?.topic).toBeUndefined();
  expect((await scan("Home", "Photography"))[0]?.topic).toBeUndefined();
});

it.each([
  ["Release notes", "https://html.spec.whatwg.org/", "Web standards"],
  ["Profile", "https://x.com/example", "Social media"],
  ["Overview", "https://partners.shopify.com/", "Online stores"],
  ["Shopify API token generation", "https://shopify.test/", "API"],
  ["Generating a Shopify merchant token", "https://shopify.test/", "Online stores"],
  ["Getting started", "https://fly.customer.io/", "Email marketing"],
  ["Reference file", "https://raw.githubusercontent.com/org/repo", "Code repositories"],
  ["Jira Android icons", "https://issues.apache.org/jira/", "Issue tracking"],
  ["Home", "https://sample.firebaseapp.com/", "Hosted apps"],
  ["", "https://build.staging.example.test/release", "Staging sites"],
  ["Online policies", "https://northinsurance.test/", "Insurance"],
  ["VirtualBox startup error", "https://guide.test/", "Virtualization"],
  [
    "Avoid expensive work in constructors",
    "https://guide.test/code/constructor",
    "Software design",
  ],
  ["Keeping tokens in localStorage", "https://reading.test/", "Web security"],
  ["Interactive tooltip demos", "https://widgets.test/", "UI components"],
  ["Accomplish tasks and stay focused", "https://example.test/", "Productivity"],
  ["Planning days off", "https://daysoff.test/", "Time off"],
  ["An HTML template", "https://resources.test/", "Web templates"],
  ["Reality show news", "https://newsroom.test/", "Entertainment"],
  ["Beta feedback", "https://inbox.test/", "Product feedback"],
  ["Learning player controls", "https://support.example.test/", "Video playback"],
])("recognizes a supported label for %s at %s", async (title, url, topic) => {
  const data = library([item(title, url)]);
  const [row] = await topics(data);
  expect(row?.topic).toBe(topic);
  expect(await analyzeCleanup(data, t)).toEqual([]);
});

it.each([
  ["Home", "https://tenant.firebaseapp.com.example.test/"],
  ["Home", "https://raw.githubusercontent.com.example.test/"],
  ["Welcome", "https://partners.shopify.com.example.test/"],
  ["Online", "https://northinsurance.example.test/"],
  ["Days off", "https://store.test/"],
  ["HTML", "https://guide.test/template"],
  ["Template", "https://guide.test/index.html"],
  ["Tokens", "https://guide.test/?q=localstorage"],
  ["", "https://staging.example.test/"],
  ["React or Vue", "https://example.test/"],
  ["Demo", "https://widgets.test/tooltip"],
])("rejects ambiguous or uncorroborated hints for %s at %s", async (title, url) => {
  expect((await topics(library([item(title, url)])))[0]?.topic).toBeUndefined();
});

it("keeps site-named homepages together without treating redirects, saved articles or projects as shortcuts", async () => {
  const leaf = (id: string, title: string, route = "", name = title) =>
    folder(id, name, [
      link(id + "-page", title, "https://" + title.toLowerCase() + ".test/" + route),
    ]);
  const entries = [
    leaf("a", "Marigold"),
    leaf("b", "Sunflower"),
    leaf("c", "Hyacinth", "?q=example"),
    leaf("d", "Lavender", "article"),
    leaf("e", "Camellia", "", "Project"),
    leaf("f", "Freesia", "#private"),
    leaf("g", "Crocus", "", "Bookmarks"),
    leaf("h", "Primrose"),
    leaf("j", "Bluebell"),
  ];
  const data = library(entries, { h: "My notes" });
  const rows = await reviewCleanup(data, t, ["Bluebell"]);
  expect(rows.filter((r) => "name" in r)).toEqual([
    expect.objectContaining({
      name: "Site shortcuts",
      reason: "shortcuts",
      source: "a",
      companions: ["b"],
    }),
  ]);
  expect(rows.some((r) => r.kind === "semantic" && ["a", "b"].includes(r.source))).toBe(false);
  expect(
    (
      await analyzeCleanup(
        library([entries[0]!, entries[1]!, folder("s", "Site shortcuts", [])]),
        t,
      )
    ).some((r) => "name" in r),
  ).toBe(false);
});

it("can propose a common front-end collection from distinct complementary page types", async () => {
  const data = library([
    item("Tooltip demos", "https://studio.test/", "Studio"),
    folder("y", "Widget", [link("other", "HTML templates", "https://widget.test/one")]),
  ]);
  expect(await analyzeCleanup(data, t)).toContainEqual(
    expect.objectContaining({ name: "Front End", source: "x", companions: ["y"] }),
  );
});

it("wraps siblings only when a second site supports the same distinctive activity", async () => {
  const docs = item("Vagrant startup error", "https://manual.test/", "Manual");
  const howto = folder("b", "Howto", [
    link("v", "Configuring VirtualBox", "https://howto.test/virtualbox"),
  ]);
  const other = folder("c", "Notes", [
    link("r", "React vs Vue - VirtualBox error", "https://notes.test/"),
  ]);
  const data = library([docs, howto, other]);
  const collection = { name: "Virtualization", source: "x", companions: ["b"] };
  expect(await analyzeCleanup(data, t)).toContainEqual(expect.objectContaining(collection));
  for (const separate of [{ ...howto, syncing: true }, folder("a", "Archive", [howto])]) {
    expect((await analyzeCleanup(library([docs, separate]), t)).some((r) => "name" in r)).toBe(
      false,
    );
  }
  expect((await topics(library([item("Help", "https://superuser.com/")])))[0]?.topic).toBe(
    "Technical Q&A",
  );
});
