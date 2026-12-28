import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { t } from "../../i18n";
import { analyzeCleanup } from "./cleanup";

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
const source = () =>
  note(
    "x",
    "Links",
    "Container orchestration basics",
    "https://sample.test/guides/kubernetes/intro",
  );
const target = () => folder("z", "Reference shelf");
const data = () => tree([source(), target()], { z: "kubernetes, orchestration" });
it("recognizes the combined evidence in a safe slug, title and custom destination without copying them", async () => {
  const snapshot = data();
  const before = structuredClone(snapshot);
  const result = await analyzeCleanup(snapshot, t);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({
    kind: "single",
    reason: "context",
    source: "x",
    target: "z",
    clues: expect.arrayContaining(["title", "path", "keyword"]),
  });
  expect(JSON.stringify(result)).not.toMatch(/kubernetes|orchestration|sample|intro/i);
  expect(snapshot).toEqual(before);
});
it("uses a sibling's name or the direct parent, including context written in another language", async () => {
  const topic = () => note("a", "Studio", "陶芸の技法", "https://studio.test/陶芸/基本");
  const photo = () =>
    note("b", "Gallery", "Ceramic glazing", "https://gallery.test/ceramic/glazing");
  const populated = folder("c", "Ceramic glazing", [
    link("p", "Glazing", "https://craft.test/intro"),
  ]);
  expect(await analyzeCleanup(tree([photo(), populated]), t)).toContainEqual(
    expect.objectContaining({ reason: "context", source: "b", target: "c" }),
  );
  expect(
    await analyzeCleanup(tree([folder("y", "工芸", [topic()])], { y: "陶芸, 技法" }), t),
  ).toContainEqual(expect.objectContaining({ source: "a", target: "y", reason: "context" }));
});
it("matches two recurring words from independent pages even for an unfamiliar subject", async () => {
  const a = note("a", "Potter", "Ceramic glaze", "https://potter.test/glaze");
  const b = folder("b", "Workshop", [
    link("b1", "Ceramic glaze basics", "https://firing.test/a"),
    link("b2", "Ceramic glaze experiments", "https://clay.test/b"),
  ]);
  expect(await analyzeCleanup(tree([a, b]), t)).toContainEqual(
    expect.objectContaining({
      reason: "evidence",
      source: "a",
      target: "b",
      clues: expect.arrayContaining(["library", "title"]),
    }),
  );
  b.children![1]!.url = "https://firing.test/a?utm_source=mail";
  expect(await analyzeCleanup(tree([a, b]), t)).toEqual([]);
});
it("keeps query, fragment, credentials and a single weak hint out of matching", async () => {
  for (const url of [
    "https://sample.test/?q=kubernetes#kubernetes",
    "https://a:b@sample.test/kubernetes",
    "https://sample.test/login/kubernetes",
    "http://localhost/kubernetes",
  ]) {
    const a = source();
    a.children![0]!.url = url;
    expect(
      await analyzeCleanup(tree([a, target()], { z: "kubernetes, orchestration" }), t),
    ).toEqual([]);
  }
});
it("preserves custom sources, client labels, sync stores, managed destinations, learned names and distinct branches", async () => {
  const anchored = source();
  anchored.title = "Client A";
  for (const library of [
    tree([anchored, target()], { z: "orchestration kubernetes" }),
    tree([source(), target()], { x: "work", z: "orchestration kubernetes" }),
    tree([source(), { ...target(), syncing: true }], { z: "orchestration kubernetes" }),
    tree([source(), { ...target(), unmodifiable: "managed" }], { z: "orchestration kubernetes" }),
    tree([source(), folder("c", "Client B", [target()])], { z: "orchestration kubernetes" }),
  ])
    expect(await analyzeCleanup(library, t)).toEqual([]);
  expect(await analyzeCleanup(data(), t, ["Links"])).toEqual([]);
});
it("does not resolve ambiguous context by folder order or move a duplicate into a destination", async () => {
  const other = folder("q", "Training");
  for (const entries of [
    [other, target()],
    [target(), other],
  ]) {
    expect(
      await analyzeCleanup(
        tree([source(), ...entries], {
          q: "orchestration kubernetes",
          z: "orchestration kubernetes",
        }),
        t,
      ),
    ).toEqual([]);
  }
  const dup = target();
  dup.children = [
    link("existing", "Copy", "https://sample.test/guides/kubernetes/intro?utm_source=test"),
  ];
  expect(await analyzeCleanup(tree([source(), dup], { z: "orchestration kubernetes" }), t)).toEqual(
    [],
  );
});
it("groups different sites by corroborated title and URL topics without inventing a folder from raw text", async () => {
  const a = note("a", "Alpha", "Install Ubuntu", "https://alpha.test/ubuntu/install");
  const b = note("b", "Beta", "Debian packages", "https://beta.test/debian");
  const c = note("c", "Gamma", "User login", "https://gamma.test/?linux=1");
  const d = note("d", "Customer", "Ubuntu support", "https://portal.test/ubuntu");
  const groups = await analyzeCleanup(tree([a, b, c, d]), t);
  expect(groups).toEqual([
    expect.objectContaining({
      kind: "single",
      reason: "cluster",
      source: "a",
      companions: ["b"],
      name: "Linux",
    }),
  ]);
  expect(await analyzeCleanup(tree([a, { ...b, syncing: true }]), t)).toEqual([]);
});
it("preserves a topical folder and expands one existing collection instead of proposing two with the same name", async () => {
  const a = note("a", "Alpha", "React hooks", "https://alpha.test/intro");
  const b = note("b", "Beta", "React state", "https://beta.test/intro");
  const c = note("c", "Gamma", "React components", "https://gamma.example.test/react/start");
  const rows = await analyzeCleanup(tree([a, b, c]), t);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ source: "a", companions: ["b", "c"], name: "React" });
});
it("uses explicit destination context before proposing a new collection", async () => {
  const a = note("a", "Alpha", "React hooks", "https://alpha.test/react/intro");
  const b = note("b", "Beta", "React state", "https://beta.test/react/state");
  const rows = await analyzeCleanup(tree([a, b, target()], { z: "react, hooks, state" }), t);
  expect(rows).toHaveLength(2);
  expect(rows.every((row) => "target" in row && row.target === "z")).toBe(true);
});

it("ignores a version-specific label, a lone URL fragment of evidence and an incidental shared word", async () => {
  const a = note("a", "Links", "React 3 animation", "https://alpha.test/react");
  const b = note("b", "Beta", "Pottery", "https://beta.test/react/intro");
  const c = note("c", "Charlie", "Bike frame details", "https://charlie.test/bike/frame");
  for (const [source, title] of [
    [a, "React 2"],
    [b, "React"],
    [c, "Frame"],
  ] as const) {
    expect(
      await analyzeCleanup(
        tree([source, folder("dest", title, [link("y", "Gardening", "https://other.test/y")])]),
        t,
      ),
    ).toEqual([]);
  }
});
it("does not use a second grouping pass to resurrect rejected sign-ins", async () => {
  const a = note("a", "Alpha", "React login", "https://alpha.test/login");
  const b = note("b", "Beta", "React login", "https://beta.test/login");
  expect(await analyzeCleanup(tree([a, b]), t)).toEqual([]);
});
it("does not supersede an existing site family with an incidental keyword", async () => {
  const a = note(
    "a",
    "Stack Overflow",
    "Container orchestration",
    "https://stackoverflow.com/kubernetes",
  );
  const b = note("b", "Server Fault", "DNS records", "https://serverfault.com/dns");
  const results = await analyzeCleanup(
    tree([a, b, target()], { z: "kubernetes orchestration" }),
    t,
  );
  expect(results).toHaveLength(1);
  expect(results[0]).toMatchObject({ name: "Technical Q&A", reason: "family" });
});
it("does not turn competing keyword matches into a new collection", async () => {
  const a = note("a", "Alpha", "React hooks", "https://alpha.test/react/hooks");
  const b = note("b", "Beta", "React effects", "https://beta.test/react/effects");
  expect(
    await analyzeCleanup(
      tree([a, b, target(), folder("q", "Shelf")], { z: "react", q: "react" }),
      t,
    ),
  ).toEqual([]);
});
it("recognizes related services by verified domains and rejects suffix lookalikes", async () => {
  const a = note("a", "Trello", "Sprint boards", "https://trello.com/t");
  const b = note("b", "Asana", "Summer plans", "https://app.asana.com/y");
  const c = note("c", "Linear", "Welcome", "https://linear.app.fraud.test/");
  expect(await analyzeCleanup(tree([a, b, c]), t)).toEqual([
    expect.objectContaining({ source: "a", companions: ["b"], name: "Project management" }),
  ]);
});
it("preserves a client identifier even on a tenant subdomain named after it", async () => {
  const source = note(
    "a",
    "Client A",
    "Container orchestration basics",
    "https://client-a.example.test/kubernetes",
  );
  expect(
    await analyzeCleanup(tree([source, target()], { z: "orchestration kubernetes" }), t),
  ).toEqual([]);
});
it("uses exact keyword context before generic filing into a populated sibling", async () => {
  const other = folder("b", "React", [
    link("a", "React forms", "https://react.dev/1"),
    link("b1", "React state", "https://react.dev/2"),
  ]);
  const source = note("c", "Links", "React hooks", "https://blog.test/react/hooks");
  const rows = await analyzeCleanup(tree([source, target(), other], { z: "react hooks" }), t);
  expect(rows).toEqual([expect.objectContaining({ target: "z", source: "c", reason: "context" })]);
});

it("recognizes the library's reference collection when the title and URL agree on documentation", async () => {
  const item = note("a", "Alpha", "Deployment documentation", "https://alpha.test/docs/deploy");
  const reference = folder("b", "Docs & References", [
    link("p", "Hardware manual", "https://lab.test/"),
  ]);
  expect(await analyzeCleanup(tree([item, reference]), t)).toEqual([
    expect.objectContaining({ source: "a", target: "b", reason: "context" }),
  ]);
});
it("does not combine separate tenant sites using a shared branded suffix alone", async () => {
  const sales = note("a", "Sales", "Team updates", "https://sales.slack.com/home");
  const notes = note("b", "Notes", "Team meeting", "https://notes.zoom.us/join");
  expect(await analyzeCleanup(tree([sales, notes]), t)).toEqual([]);
});
it("offers a shared technical parent only after more specific collections get first choice", async () => {
  const vue = note("v", "Alpha", "Vue components", "https://alpha.test/vue");
  const angular = note("a", "Beta", "Angular components", "https://beta.test/angular");
  const more = note("b", "Gamma", "Angular forms", "https://gamma.test/angular");
  const groups = await analyzeCleanup(tree([vue, angular]), t);
  expect(groups).toEqual([
    expect.objectContaining({
      reason: "broader",
      name: "Front End",
      source: "v",
      companions: ["a"],
    }),
  ]);
  expect(await analyzeCleanup(tree([vue, angular, more]), t)).toEqual([
    expect.objectContaining({ name: "Angular", source: "a", companions: ["b"] }),
  ]);
});
it("matches existing local aliases for parent topics and never creates a competing folder", async () => {
  const topic = note("x", "Links", "PostgreSQL indexes", "https://lab.test/postgresql");
  const shelf = folder("y", "DB", [link("p", "SQL indexes", "https://sql.test/a")]);
  expect(await analyzeCleanup(tree([topic, shelf]), t)).toEqual([
    expect.objectContaining({ source: "x", target: "y", reason: "context" }),
  ]);
});
it("preserves a more precise subject when a broadly related folder also matches", async () => {
  const source = note("x", "Journal", "Kubernetes operators", "https://journal.test/kubernetes");
  const a = folder("a", "Kubernetes", [link("p", "Kubernetes", "https://kubernetes.io/a")]);
  const b = folder("b", "Infrastructure", [link("q", "Cloud", "https://cloud.test/b")]);
  expect(await analyzeCleanup(tree([a, b, source]), t)).toEqual([
    expect.objectContaining({ source: "x", target: "a" }),
  ]);
});
it("recognizes admin templates without using an admin login as a source", async () => {
  const a = note("a", "Alpha", "Bootstrap admin template", "https://alpha.test/bootstrap");
  const b = note("b", "Beta", "Bootstrap UI", "https://beta.test/bootstrap");
  const c = note(
    "c",
    "Charlie",
    "Admin login template with Bootstrap",
    "https://charlie.test/login",
  );
  expect(await analyzeCleanup(tree([a, b, c]), t)).toEqual([
    expect.objectContaining({ source: "a", companions: ["b"], name: "Bootstrap" }),
  ]);
});
it("uses a help subdomain only when a matching reference title confirms its purpose", async () => {
  const source = note("a", "Help", "User documentation", "https://help.alpha.test/start");
  const other = note("b", "Beta", "Getting started", "https://help.beta.test/start");
  const dest = folder("z", "Docs & References", [link("p", "Reference", "https://other.test/a")]);
  expect(await analyzeCleanup(tree([source, other, dest]), t)).toEqual([
    expect.objectContaining({
      source: "a",
      target: "z",
      clues: expect.arrayContaining(["title", "host"]),
    }),
  ]);
});

it("does not refile a page on a generic fragment of a proposed search phrase", async () => {
  const create = (title: string) =>
    tree([note("x", "Links", title, "https://compiler.test/programming/intro"), target()], {
      z: "API, application programming interface",
    });
  expect(await analyzeCleanup(create("Functional programming"), t)).toEqual([]);
  expect(await analyzeCleanup(create("Application programming interface"), t)).toContainEqual(
    expect.objectContaining({ source: "x", target: "z", reason: "context" }),
  );
});

it("does not let a single API term pull a different subject into a one-page destination", async () => {
  const pages = [
    note("a", "Links", "MEAN stack API implementation", "https://guide.test/api/mean-stack"),
    note("b", "Shelf", "API introduction", "https://studio.test/api"),
  ];
  expect(
    await analyzeCleanup(tree(pages, { b: "API, application programming interface" }), t),
  ).toEqual([]);
});
