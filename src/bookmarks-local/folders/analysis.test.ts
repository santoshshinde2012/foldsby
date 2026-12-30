import { expect, it, vi } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { withTopics } from "../../lib/bookmarks/topic-index";
import { suggestTopics } from "../auto-topics";
import { planFolders } from "./refactor-plan";
import { editsFor } from "./drafts";
import { analyzeLibrary, selectedDrafts } from "./analysis";

type Node = chrome.bookmarks.BookmarkTreeNode;
const link = (id: string, title: string, url = "https://react.dev/" + id): Node => ({
  id,
  title,
  url,
  syncing: false,
});
const folder = (id: string, title: string, children: Node[] = []): Node => ({
  id,
  title,
  children,
  syncing: false,
});
function seed(children: Node[], context = "") {
  const tree = folder("0", "", [folder("bar", "Bookmarks bar", children)]);
  function parent(node: Node) {
    node.children?.forEach((child) => {
      child.parentId = node.id;
      parent(child);
    });
  }
  parent(tree);
  const data = projectTree([tree]);
  const contexts = new Map<string, string>();
  if (context) contexts.set("x", context);
  return { ...data, contexts };
}
const react = () => [
  link("1", "React hooks for forms"),
  link("2", "React hooks for effects"),
  link("3", "React state"),
];
const sample = () =>
  seed([folder("dev", "Development"), folder("x", "New folder", react())], "work project");
it("uses distinct page evidence for a name, an existing parent and new keywords, without writing", async () => {
  const data = sample();
  const before = structuredClone(data);
  const rows = await analyzeLibrary(data, "en");
  expect(data).toEqual(before);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    id: "x",
    pages: 3,
    name: "React",
    parentId: "dev",
    subject: "React",
    support: 3,
  });
  expect(rows[0]!.context).toMatch(/^work project, /);
  expect(rows[0]!.context).toContain("hooks");
  const edits = editsFor(data.folders, data.contexts, selectedDrafts(data, rows, new Set()));
  expect(planFolders(data.folders, edits.edits).changes[0]?.after).toBe(
    "Bookmarks bar / Development / React",
  );
});
it("lets the reviewer skip individual fields without implicitly changing them", async () => {
  const data = sample(),
    rows = await analyzeLibrary(data, "en");
  const drafts = selectedDrafts(data, rows, new Set(["x:name", "x:parentId"]));
  expect(editsFor(data.folders, data.contexts, drafts).edits).toEqual([]);
  expect(drafts.get("x")?.context).toContain("hooks");
});
it("does not count tracking copies or repeated tokens on a single page as independent support", async () => {
  const data = seed([
    folder("x", "New folder", [
      link("1", "React React React"),
      link("2", "React React React", "https://react.dev/1?utm_source=email"),
    ]),
  ]);
  expect(await analyzeLibrary(data, "en")).toEqual([]);
});
it("avoids permanent folders, private hosts, managed entries and credentials", async () => {
  const invalid = [
    "file:///tmp/file",
    "https://john:pwd@react.dev/private",
    "http://127.0.0.1/tests",
    "chrome://settings/",
    "https://example.local/1",
    "javascript:void(0)",
  ];
  const data = seed([
    ...react(),
    { ...folder("managed", "New folder", react()), unmodifiable: "managed" },
    folder(
      "x",
      "Misc",
      invalid.map((url, i) => link("x" + i, "React hooks", url)),
    ),
  ]);
  expect(await analyzeLibrary(data, "en")).toEqual([]);
});
it("keeps intentional names and excludes personal notes, emails and URL secrets from suggestions", async () => {
  const data = seed([
    folder(
      "x",
      "Research for Sam",
      ["a", "b"].map((id) =>
        link(
          id,
          "React hooks admin@vault.example",
          "https://books.test/secretpath/" + id + "?token=secretquery",
        ),
      ),
    ),
  ]);
  for (const page of data.bookmarks) page.note = "sensitive";
  const rows = await analyzeLibrary(data, "en");
  expect(rows[0]?.name).toBeUndefined();
  expect(rows[0]?.context).toMatch(/hooks/);
  expect(JSON.stringify(rows)).not.toMatch(/admin|vault|sensitive|secretpath|secretquery/);
});
it("keeps useful context, does not fill up the field with duplicates or overflow 300 characters", async () => {
  const data = sample();
  data.contexts.set("x", "x".repeat(299));
  const [row] = await analyzeLibrary(data, "en");
  expect(row?.context).toBeUndefined();
  data.contexts.set("x", "Hooks, REACT.DEV, React, Front End");
  const [repeated] = await analyzeLibrary(data, "en");
  expect(repeated?.context).toBeUndefined();
});
it("only suggests non-conflicting sibling names, regardless of folder traversal order", async () => {
  const existing = folder("r", "React");
  const candidate = folder("x", "Misc", react());
  for (const order of [
    [candidate, existing],
    [existing, candidate],
  ]) {
    const data = seed(order);
    const [row] = await analyzeLibrary(data, "en");
    expect(row?.context).toBeTruthy();
    expect(row?.name).toBeUndefined();
  }
});
it("declines a topical rename when the library is split between subjects", async () => {
  const data = seed([
    folder("x", "Stuff", [
      ...react(),
      ...["a", "b", "c"].map((id) => link(id, "Python " + id, "https://python.org/" + id)),
    ]),
  ]);
  const [row] = await analyzeLibrary(data, "en");
  expect(row?.name).toBeUndefined();
});
it("finds recurring subjects beyond the library preview and supports non-Latin titles", async () => {
  const pages = Array.from({ length: 501 }, (_, i) =>
    link("n" + i, "Example", "https://localhost/" + i),
  );
  const data = seed([
    folder("x", "New folder", [
      ...pages,
      link("a", "京都 鉄道", "https://trains.test/a"),
      link("b", "京都 山", "https://walks.test/b"),
    ]),
  ]);
  const check = vi.fn(async () => {});
  const [row] = await analyzeLibrary(data, "ja", check);
  expect(check).toHaveBeenCalled();
  expect(row?.name).toBe("京都");
});
it("leaves an already organized folder alone on the next review", async () => {
  const data = sample();
  const rows = await analyzeLibrary(data, "en");
  const next = seed(
    [folder("dev", "Development", [folder("x", "React", react())])],
    rows[0]!.context,
  );
  expect(await analyzeLibrary(next, "en")).toEqual([]);
});
it("keeps an existing meaningful folder label while offering safe formatting fixes", async () => {
  const [row] = await analyzeLibrary(seed([folder("x", "my__side   projects", react())]), "en");
  expect(row?.name).toBe("My Side Projects");
});

it("finds recurring phrases outside the catalog without guessing from unrelated title words", async () => {
  const data = seed([
    folder("travel", "Travel"),
    folder("x", "New folder", [
      link("a", "Lake Como travel guide", "https://walks.test/a"),
      link("b", "Lake Como hotel tips", "https://stays.test/b"),
      link("c", "Lake Como trip planner", "https://rail.test/c"),
    ]),
  ]);
  const [row] = await analyzeLibrary(data, "en");
  expect(row).toMatchObject({
    name: "Lake Como",
    subject: "Lake Como",
    support: 3,
    parentId: "travel",
  });
  expect(row?.context).toContain("Travel");
});

it("does not concatenate equally common words that never appear together", async () => {
  const data = seed([
    folder("x", "Untitled", [
      link("a", "Painting for artists", "https://art.test/a"),
      link("b", "Artists and painting", "https://art.test/b"),
      link("c", "Painting with artists", "https://art.test/c"),
    ]),
  ]);
  const [row] = await analyzeLibrary(data, "en");
  expect(row?.name).toBeUndefined();
});

it("does not use a generic publishing platform as the subject of a folder", async () => {
  const data = seed([
    folder("x", "New folder", [
      link("a", "Embroidery shapes", "https://github.com/group/patterns"),
      link("b", "Embroidery tutorials", "https://github.com/group/loops"),
    ]),
  ]);
  const [row] = await analyzeLibrary(data, "en");
  expect(row).toMatchObject({ name: "Embroidery" });
  expect(row?.context).toContain("github.com");
});

it("scans 10,000 pages in batches, including the last folder, and can stop on close", async () => {
  const library = seed(
    Array.from({ length: 100 }, (_, i) =>
      folder(
        "section-" + i,
        "Project " + i,
        Array.from({ length: 100 }, (_, j) => link(i + "-" + j, "React hooks " + j)),
      ),
    ),
  );
  let calls = 0;
  const rows = await analyzeLibrary(library, "en", async () => {
    calls++;
  });
  expect(rows).toHaveLength(100);
  expect(rows.at(-1)).toMatchObject({ id: "section-99", pages: 100, support: 100 });
  expect(calls).toBeGreaterThan(1);
  const stop = vi.fn(async () => {
    throw new Error("Settings closed");
  });
  await expect(analyzeLibrary(library, "en", stop)).rejects.toThrow("Settings closed");
  expect(stop).toHaveBeenCalledOnce();
});

it("keeps the subject of direct links out of a mixed branch, even with an empty child", async () => {
  const data = seed([folder("x", "Links", [...react(), folder("c", "Passports")])]);
  expect(await analyzeLibrary(data, "en")).toEqual([]);
});

it("uses the shared subject of a version and a sibling without guessing from a number alone", async () => {
  const data = seed([
    folder("group", "Learning", [
      folder("v", "Vue", [
        link("1", "Vue guide", "https://vuejs.org/guide"),
        link("2", "Vue forms", "https://vuejs.org/forms"),
      ]),
      folder("x", "Vue3", [
        link("3", "Vue watch", "https://vuejs.org/watch"),
        link("4", "Vue effects", "https://vuejs.org/effect"),
        folder("c", "Examples"),
      ]),
      folder("other", "Project3", react()),
    ]),
  ]);
  const rows = await analyzeLibrary(data, "en");
  expect(rows.find((r) => r.id === "x")).toMatchObject({
    name: "Vue 3",
    parentId: "v",
    subject: "Vue",
    support: 2,
  });
  expect(rows.find((r) => r.id === "other")?.name).toBeUndefined();
  const { edits } = editsFor(
    data.folders,
    data.contexts,
    selectedDrafts(data, rows, new Set(["x:name"])),
  );
  const plan = planFolders(data.folders, edits);
  expect(plan.error).toBeUndefined();
  expect(plan.changes.find((c) => c.id === "c")?.after).toBe(
    "Bookmarks bar / Learning / Vue / Vue3 / Examples",
  );
});

it("only shortens a repeated subject if the matching parent move is selected", async () => {
  const data = seed([
    folder("guide", "Learning", [
      folder("t", "React"),
      folder("x", "React Form Validation", react()),
    ]),
  ]);
  const rows = await analyzeLibrary(data, "en");
  const row = rows.find((r) => r.id === "x");
  expect(row).toMatchObject({ name: "Form Validation", parentId: "t" });
  const partial = selectedDrafts(data, rows, new Set(["x:parentId"]));
  expect(partial.get("x")?.name ?? "React Form Validation").toBe("React Form Validation");
  expect(selectedDrafts(data, rows, new Set(["x:name"])).get("x")).toMatchObject({
    name: "React Form Validation",
    parentId: "t",
  });
  expect(selectedDrafts(data, rows, new Set()).get("x")).toMatchObject({
    name: "Form Validation",
    parentId: "t",
  });
});

it("retains compound product and project names instead of blindly stripping prefixes", async () => {
  const data = seed([folder("t", "React"), folder("x", "React Native", react())]);
  const rows = await analyzeLibrary(data, "en");
  expect(rows.find((r) => r.id === "x")?.name).toBeUndefined();
});

it("organizes technical references into a unique sibling without spreading direct API keywords to other folders", async () => {
  const data = seed([
    folder("docs", "Documentation", [
      link("1", "API catalog", "https://library.test/api"),
      link("2", "API methods", "https://library.test/methods"),
    ]),
    folder("x", "APIs", [
      link("3", "API requests", "https://spec.test/client"),
      link("4", "REST API", "https://spec.test/server"),
    ]),
  ]);
  const rows = await analyzeLibrary(data, "en");
  expect(rows.find((r) => r.id === "x")).toMatchObject({ parentId: "docs" });
  expect(rows.find((r) => r.id === "docs")?.context).toBeUndefined();
});

it("adds a site's spelling and meaning only with corroboration and preserves user context", async () => {
  const data = seed(
    [
      folder("x", "youtube", [
        link("1", "A performance", "https://youtube.com/watch?v=abc"),
        link("2", "A rehearsal", "https://youtube.com/watch?v=def"),
      ]),
    ],
    "evening routine",
  );
  const row = (await analyzeLibrary(data, "en"))[0];
  expect(row?.name).toBe("YouTube");
  expect(row?.context).toMatch(/^evening routine, .*video/i);
  expect(row?.context).not.toMatch(/entertainment|youtube\.com/i);
  expect(row?.support).toBe(2);
});

it("does not attach a minority framework to an entire technical collection", async () => {
  const data = seed([
    folder(
      "x",
      "Git",
      Array.from({ length: 9 }, (_, i) =>
        link("b" + i, i < 2 ? "React" : "Project " + i, "https://github.com/org/" + i),
      ),
    ),
  ]);
  const row = (await analyzeLibrary(data, "en"))[0];
  expect(row).toMatchObject({ name: "Git & GitHub" });
  expect(row?.context).not.toMatch(/React|github\.com/i);
});

it("does not repeat a parent name on an evidence-backed stack under a learning folder", async () => {
  const data = seed([
    folder("l", "Learn", [
      folder("x", "MernStack Learn", [
        link("1", "MERN stack example", "https://course.test/1"),
        link("2", "MERN stack guide", "https://course.test/2"),
        folder("n", "Lessons"),
      ]),
    ]),
  ]);
  const row = (await analyzeLibrary(data, "en")).find((r) => r.id === "x");
  expect(row?.name).toBe("MERN Stack");
  expect(row?.context).toMatch(/MongoDB/i);
});

it("keeps tool shorthand inside a custom project, with local search synonyms", async () => {
  const pages = ["blue", "green", "red"].map((id) =>
    link(id, "Versions " + id, "https://gitlab.com/team/" + id),
  );
  const data = seed([folder("p", "Orchid launch", [folder("x", "git", pages)])]);
  const [row] = await analyzeLibrary(data, "en");
  expect(row?.context).toContain("source control");
  expect(row?.name).toBeUndefined();
});

it("uses the package ecosystem as corroboration for a specific comparison-tool alias", async () => {
  const pages = ["one", "two"].map((id) =>
    link(id, "npm " + id, "https://" + id + ".test/compare"),
  );
  const [row] = await analyzeLibrary(seed([folder("x", "NPMTrend", pages)]), "en");
  expect(row).toMatchObject({ name: "npm trends", support: 2 });
  expect(row?.context).toContain("package comparison");
  const [unrelated] = await analyzeLibrary(seed([folder("x", "NPM", pages)]), "en");
  expect(unrelated?.name).toBeUndefined();
});

it("does not add a subject already searchable in the new parent after shortening a label", async () => {
  const data = seed(
    [folder("a", "React", [folder("x", "Form Validation", react())])],
    "hooks, react.dev, Front End",
  );
  expect(await analyzeLibrary(data, "en")).toEqual([]);
});

it("excludes weak title fragments and subdomains that might identify a project", async () => {
  const pages = ["one", "two", "three", "four", "five"].map((id, i) =>
    link(id, i < 2 ? "Testing" : "Guide " + id, "https://tenant.example.com/" + id),
  );
  const [row] = await analyzeLibrary(seed([folder("x", "Logbook", pages)]), "en");
  expect(row?.context ?? "").not.toMatch(/Testing|tenant/i);
});

it("keeps the only child of a user folder in place without hiding independent improvements", async () => {
  const data = seed([
    folder("dev", "Development"),
    folder("group", "Misc", [folder("x", "New folder", react())]),
  ]);
  const rows = await analyzeLibrary(data, "en");
  const row = rows.find((r) => r.id === "x");
  expect(row).toMatchObject({ name: "React" });
  expect(row?.parentId).toBeUndefined();
  expect(selectedDrafts(data, rows, new Set()).get("x")?.parentId).toBe("group");
  // The owner can still explicitly move the only child in the manual editor.
  expect(
    planFolders(data.folders, [{ id: "x", name: "React", parentId: "dev" }]).error,
  ).toBeUndefined();
});

it("does not count a stationary empty folder as a backup for a populated child", async () => {
  const data = seed([
    folder("dev", "Development"),
    folder("group", "Misc", [folder("x", "New folder", react()), folder("empty", "Travel")]),
  ]);
  const rows = await analyzeLibrary(data, "en");
  expect(rows.find((row) => row.id === "x")).toMatchObject({ name: "React" });
  expect(rows.some((row) => row.parentId)).toBe(false);
});

it("keeps a populated path through every level even if another move relies on it", async () => {
  const data = seed([
    folder("dev", "Development"),
    folder("outer", "Misc", [
      folder("x", "React forms", react()),
      folder("inner", "Links", [
        folder("y", "React effects", [link("4", "React effects"), link("5", "React effects")]),
        folder("empty", "Travel"),
      ]),
    ]),
  ]);
  const rows = await analyzeLibrary(data, "en");
  expect(rows.filter((row) => row.parentId).map((row) => row.id)).toEqual(["x"]);
});

it.each([
  ["System Design", "System Design · Scaling", "System architecture · Caching"],
  ["Design Patterns", "Design Patterns · Observer", "Factory Method design pattern"],
])(
  "names a generic folder %s using independent titles with different spellings",
  async (name, a, b) => {
    const data = seed([
      folder("d", "Design"),
      folder("software", "Software design"),
      folder("x", "Misc", [
        link("a", a, "https://resources.test/a"),
        link("b", b, "https://other.test/b"),
      ]),
    ]);
    const [row] = await analyzeLibrary(data, "en");
    expect(row).toMatchObject({ name, subject: name, support: 2 });
    expect(row?.parentId).toBeUndefined();
    const topics = suggestTopics(data.bookmarks, []).map(({ topic }) => topic);
    const bookmarks = withTopics(data.bookmarks, topics);
    const [personal] = await analyzeLibrary({ ...data, topics, bookmarks }, "en");
    expect(personal).toMatchObject({ name, parentId: "software", personal: true, support: 2 });
  },
);

it("does not use the word Design to group two different engineering subjects", async () => {
  const data = seed([
    folder("d", "Design"),
    folder("x", "Links", [
      link("a", "System Design", "https://resources.test/a"),
      link("b", "Design Patterns", "https://other.test/b"),
    ]),
  ]);
  const [row] = await analyzeLibrary(data, "en");
  expect(row?.name).toBeUndefined();
  expect(row?.parentId).toBeUndefined();
});
