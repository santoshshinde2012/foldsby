import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { analyzeLibrary, initiallySkipped, selectedDrafts } from "./analysis";
import { editsFor } from "./drafts";

type Node = chrome.bookmarks.BookmarkTreeNode;
const folder = (id: string, title: string, children: Node[] = []): Node => ({
  id,
  title,
  children,
  syncing: false,
});
function sample(
  name = "ACME",
  url = "https://www.acmeinsurance.test/",
  title = "Online",
  peers: Node[] = [],
) {
  const page: Node = { id: "page", title, url, syncing: false };
  const source = folder("brand", name, [page]);
  const shelf = folder("shelf", "Companies", [source, ...peers]);
  const root = folder("bar", "Bar", [shelf]);
  function connect(node: Node) {
    for (const child of node.children ?? []) {
      child.parentId = node.id;
      connect(child);
    }
  }
  function read() {
    connect(root);
    return { ...projectTree([root]), contexts: new Map<string, string>() };
  }
  return { read, page, source, shelf };
}

it("offers an opt-in local brand expansion with independently reviewable search keywords", async () => {
  const data = sample().read();
  const before = structuredClone(data);
  const rows = await analyzeLibrary(data, "en", undefined, []);
  expect(rows).toEqual([
    {
      id: "brand",
      name: "ACME Insurance",
      context: "insurance, coverage, policies, claims",
      pages: 1,
      support: 1,
      subject: "Insurance",
    },
  ]);
  const skip = initiallySkipped(rows);
  expect(skip).toEqual(new Set(["brand:name", "brand:context"]));
  expect(selectedDrafts(data, rows, skip).size).toBe(0);
  const draft = selectedDrafts(data, rows, new Set(["brand:context"]));
  expect(editsFor(data.folders, data.contexts, draft)).toEqual({
    edits: [{ id: "brand", name: "ACME Insurance", parentId: "shelf" }],
    keywords: new Map(),
  });
  expect(
    editsFor(data.folders, data.contexts, selectedDrafts(data, rows, new Set(["brand:name"])))
      .edits,
  ).toEqual([]);
  expect(data).toEqual(before);
});

it.each([
  ["ZENO", "https://public.zenoairlines.test/", "ZENO Airlines", "ZENO Airlines"],
  ["XRY", "https://online.xrybank.test", "Online banking", "XRY Bank"],
  ["ACME", "https://online.acmeinsurance.test", "Online policies", "ACME Insurance"],
])("preserves %s and expands only the exact second-level name", async (name, url, title, after) => {
  const data = sample(name, url, title).read();
  expect(await analyzeLibrary(data, "en")).toMatchObject([{ id: "brand", name: after, pages: 1 }]);
});

it.each([
  "https://acmeinsurance.test.example/",
  "https://acmeinsurance.test.example.test/",
  "https://acmeinsurance.test/quotes",
  "https://acmeinsurance.test/online/login",
  "https://acmeinsurance.test/secret/../home",
  "https://acmeinsurance.test/home?redirect=account",
  "https://acmeinsurance.test/home/project",
  "https://acmeinsurance.test/home-private",
  "https://acmeinsurance.test/%68ome",
  "https://acmeinsurance.test/?token=abc",
  "https://acmeinsurance.test/#private",
  "https://acmeinsurance.local/",
  "https://john:pw@acmeinsurance.test/",
  "https://private.acmeinsurance.test/",
  "https://accounts.acmeinsurance.test/",
  "https://otheracmeinsurance.test/",
  "https://acmeinsurances.test/",
  "https://acmeinsurancehelp.test/",
  "https://acmeonline.test/",
  "https://acmeservices.test/",
  "https://acme-insurance.test/",
  "https://acmeinsurance.test:8443/",
  "https://fake.acmeinsurance.test/",
  "https://ａｃｍｅinsurance.test/",
])("rejects a nonpublic, weak or lookalike homepage %s", async (url) => {
  expect(await analyzeLibrary(sample("ACME", url).read(), "en")).toEqual([]);
});

it.each([
  "Login online",
  "Online • private@domain.test",
  "Online Banking",
  "Other Insurance Online",
  "Online account",
  "Online staging",
  "Company portal",
  "Welcome",
  "Buy now",
  "ACME Insurance sign-in",
])("does not trust competing, sensitive or weak title %s", async (title) => {
  expect(await analyzeLibrary(sample("ACME", undefined, title).read(), "en")).toEqual([]);
});

it.each([
  "AUTO",
  "LIFE",
  "TEAM",
  "DOCS",
  "HOME",
  "BANK",
  "LINKS",
  "WORK",
  "MISC",
  "GIT",
  "WEB",
  "Acme",
  "acme",
  "A",
  "ACME Client",
])("does not reinterpret %s as a brand", async (name) => {
  expect(
    await analyzeLibrary(
      sample(name, "https://" + name.toLowerCase() + "insurance.test/").read(),
      "en",
    ),
  ).toEqual([]);
});

it("skips protected pages, branches and misleading duplicate singletons", async () => {
  for (const field of ["shelf", "source", "page"] as const) {
    const fixture = sample();
    fixture[field].unmodifiable = "managed";
    expect(await analyzeLibrary(fixture.read(), "en")).toEqual([]);
  }
  const { source, page, read } = sample();
  source.children!.push(folder("child", "Empty"));
  expect(await analyzeLibrary(read(), "en")).toEqual([]);
  source.children![1] = { ...page, id: "copy" };
  expect(await analyzeLibrary(read(), "en")).toEqual([]);
});

it("does not override a learned or tagged path, collide with a sibling, or reinterpret a saved expansion", async () => {
  for (const name of ["ACME", "ACME Insurance", "Companies"]) {
    expect(await analyzeLibrary(sample().read(), "en", undefined, [name.toLowerCase()])).toEqual(
      [],
    );
  }
  for (const id of ["brand", "shelf"]) {
    const data = sample().read();
    data.contexts.set(id, "my saved context");
    expect(await analyzeLibrary(data, "en")).toEqual([]);
  }
  for (const name of ["Acme insurance", "ACME", "Insurance", "ACME-Insurance"]) {
    expect(
      await analyzeLibrary(
        sample(undefined, undefined, undefined, [folder("peer", name)]).read(),
        "en",
      ),
    ).toEqual([]);
  }
  expect(await analyzeLibrary(sample("ACME Insurance").read(), "en")).toEqual([]);
});

it.each(["/home", "/Home/", "/online", "/index.html", "/home.aspx"])(
  "allows a simple public landing path %s",
  async (path) => {
    const data = sample("ACME", "https://acmeinsurance.test" + path).read();
    expect(await analyzeLibrary(data, "en")).toMatchObject([{ name: "ACME Insurance" }]);
  },
);

it("preserves ordinary selection defaults when a one-page expansion shares a review", async () => {
  const sibling = folder(
    "other",
    "New folder",
    ["a", "b"].map((id) => ({
      id,
      title: "React hooks",
      url: "https://react.dev/" + id,
      syncing: false,
    })),
  );
  const data = sample(undefined, undefined, undefined, [sibling]).read();
  const rows = await analyzeLibrary(data, "en");
  const drafts = selectedDrafts(data, rows, initiallySkipped(rows));
  expect(drafts.get("other")?.name).toBe("React");
  expect(drafts.has("brand")).toBe(false);
});

it("accepts a branded landing page only when the folder, title, site and public slug agree", async () => {
  const url = "https://hub.acmeinsurance.test/ACMEOnline/";
  const title = "ACME online home";
  expect(await analyzeLibrary(sample("ACME", url, title).read(), "en")).toMatchObject([
    { name: "ACME Insurance", pages: 1 },
  ]);
  for (const other of [
    url.replace("ACMEOnline", "ZENOOnline"),
    url.replace("acmeinsurance", "acmeinsurance-other"),
    url.replace("hub.", "account."),
    url.replace("hub.", "dev."),
    url.replace("hub.", "hub.example."),
    url + "?ref=other",
    url + "login",
    url.replace("https:", "http:"),
  ]) {
    expect(await analyzeLibrary(sample("ACME", other, title).read(), "en")).toEqual([]);
  }
  expect(await analyzeLibrary(sample("ACME", url, "Online").read(), "en")).toEqual([]);
});
