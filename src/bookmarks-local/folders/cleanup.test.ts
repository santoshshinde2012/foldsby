import { expect, it, vi } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { t } from "../../i18n";
import { analyzeCleanup } from "./cleanup";
import { cleanupProfiles } from "./cleanup-signals";

type Node = chrome.bookmarks.BookmarkTreeNode;
const link = (id: string, url = "https://react.dev/" + id): Node => ({
  id,
  url,
  title: "React state tutorial",
  syncing: false,
});
const folder = (id: string, title: string, children: Node[] = []): Node => ({
  id,
  title,
  children,
  syncing: false,
});
function sample(...children: Node[]) {
  const tree = folder("0", "", [
    folder("bar", "Bookmarks Bar", children),
    folder("other", "Other"),
  ]);
  function parent(node: Node) {
    for (const child of node.children ?? []) {
      child.parentId = node.id;
      parent(child);
    }
  }
  parent(tree);
  return { ...projectTree([tree]), contexts: new Map<string, string>() };
}

it("only flags childless, expendable folders and respects context, live filing choices and managed ancestors", async () => {
  const data = sample(
    folder("x", "Vacation", [folder("y", "Old ideas"), link("current")]),
    { ...folder("z", "Team", [folder("k", "Unused")]), unmodifiable: "managed" },
    folder("a", "Inbox"),
    folder("b", "Read later"),
    folder("c", "Saved"),
    folder("d", "Photos"),
    folder("e", ""),
  );
  data.contexts.set("c", "for a future project");
  const original = structuredClone(data);
  const result = await analyzeCleanup(data, t, ["photos"]);
  expect(result).toEqual([{ kind: "empty", source: "y", reason: "vacant" }]);
  expect(data).toEqual(original);
});

it("requires eligible evidence for every page and gives tracking copies only one vote", async () => {
  const data = sample(
    folder("x", "React", [link("1"), link("2", "https://react.dev/1?utm_source=copy")]),
    folder("y", "Internal", [link("3"), link("4", "http://localhost/")]),
    folder("z", "Secrets", [link("5", "https://a:b@react.dev/")]),
  );
  const profiles = await cleanupProfiles(data, []);
  expect(profiles.map((p) => p.folder.id)).toEqual(["x"]);
  expect(profiles[0]!.urls.size).toBe(1);
  expect(profiles[0]!.hosts.get("react.dev")).toBe(1);
  expect(profiles[0]!.topics.get("React")).toBe(1);
});

it("resolves competing destinations only once and returns IDs and reasons without retaining page data", async () => {
  const data = sample(
    folder("a", "React", [link("1"), link("2")]),
    folder("b", "react", [link("3")]),
    folder("c", "Temporary", [link("4")]),
    folder("d", "Unrelated", [link("5", "file:///local")]),
  );
  const original = structuredClone(data);
  const result = await analyzeCleanup(data, t);
  expect(result).toContainEqual({ kind: "merge", source: "b", target: "a", reason: "names" });
  expect(result.filter((r) => r.source === "b")).toHaveLength(1);
  expect(result.some((r) => r.source === "d")).toBe(false);
  expect(result.every((r) => !("target" in r) || !result.some((o) => o.source === r.target))).toBe(
    true,
  );
  expect(JSON.stringify(result)).not.toContain("react.dev");
  expect(await analyzeCleanup(data, t)).toEqual(result);
  expect(data).toEqual(original);
});

it("withholds uncertain and out-of-scope destinations and never counts a folder with a child as a singleton", async () => {
  const data = sample(
    folder("a", "React", [link("1"), link("2")]),
    { ...folder("b", "React", [link("3")]), syncing: true },
    folder("c", "React", [link("4"), folder("f", "Inbox")]),
    folder("d", "React", [link("5")]),
  );
  data.contexts.set("d", "personal");
  expect(await analyzeCleanup(data, t)).toEqual([]);
});

it("stops on cancellation without touching the snapshot", async () => {
  const data = sample(folder("x", "Books", [link("1")]));
  const original = structuredClone(data);
  const cancel = vi.fn(async () => {
    throw new Error("cancelled");
  });
  await expect(analyzeCleanup(data, t, [], cancel)).rejects.toThrow("cancelled");
  expect(cancel).toHaveBeenCalledOnce();
  expect(data).toEqual(original);
});
const site = (id: string, title: string, host: string, n = 1) =>
  folder(
    id,
    title,
    Array.from({ length: n }, (_, i) => ({
      ...link(id + i, "https://" + host + "/" + id + i),
      title: "Example",
    })),
  );

it("groups related sibling collections when the name and every hostname agree", async () => {
  const data = sample(
    site("a", "Stack Overflow", "stackoverflow.com", 3),
    site("b", "Ask Ubuntu", "askubuntu.com"),
    site("c", "Super User", "superuser.com.other.test"),
    site("d", "Project Delta", "serverfault.com"),
  );
  expect(await analyzeCleanup(data, t)).toEqual([
    { kind: "merge", reason: "family", source: "a", companions: ["b"], name: "Technical Q&A" },
  ]);
});

it("groups two one-page folders into a new localized collection without duplicating a sibling", async () => {
  const pair = [site("a", "Unsplash", "unsplash.com"), site("b", "Pexels", "pexels.com")];
  expect(await analyzeCleanup(sample(...pair), () => "Fotos")).toEqual([
    { kind: "single", reason: "family", source: "a", companions: ["b"], name: "Fotos" },
  ]);
  expect(
    await analyzeCleanup(sample(...pair, folder("z", "Fotos", [link("z1")])), () => "Fotos"),
  ).toEqual([]);
  expect(await analyzeCleanup(sample(pair[0]!, { ...pair[1]!, syncing: true }), t)).toEqual([]);
  expect(await analyzeCleanup(sample(pair[0]!, folder("sub", "Sub", [pair[1]!])), t)).toEqual([]);
});

it("never repeats a parent collection or counts two aliases for one product", async () => {
  const pair = [site("a", "Unsplash", "unsplash.com"), site("b", "Pexels", "pexels.com")];
  expect(await analyzeCleanup(sample(folder("s", "Stock photos", pair)), t)).toEqual([]);
  expect(
    await analyzeCleanup(
      sample(site("x", "XD", "xd.adobe.com"), site("z", "Adobe XD", "xd.adobe.com")),
      t,
    ),
  ).toEqual([]);
});
it("matches a specific title topic across site-named singletons and ignores unrelated projects", async () => {
  const page = (id: string, name: string, text: string) =>
    folder(id, name, [{ ...link(id + "1", "https://" + id + ".test"), title: text }]);
  const data = sample(
    page("workshop", "Workshop", "Docker networking"),
    page("lessons", "Lessons", "Docker containers"),
    page("studio", "Project summer", "Docker workshop"),
  );
  expect(await analyzeCleanup(data, t)).toEqual([
    {
      kind: "single",
      source: "workshop",
      companions: ["lessons"],
      name: "Docker",
      reason: "subject",
      clues: ["title"],
    },
  ]);
});
it("does not turn platform boilerplate in a title into a shared subject", async () => {
  const repo = (id: string) => ({
    ...link(id, "https://github.com/org/" + id),
    title: "GitHub - " + id,
  });
  expect(
    await analyzeCleanup(
      sample(
        folder("a", "Links", [repo("garden")]),
        folder("b", "Tools", [repo("yarn"), repo("bread")]),
      ),
      t,
    ),
  ).toEqual([]);
});

it("cannot dismantle an unrelated singleton because two other sites share a common route", async () => {
  const source = folder("s", "Moonlight", [
    { ...link("x", "https://potter.example/docs/getting-started/wheels"), title: "Pottery" },
  ]);
  const section = (id: string, title: string, hosts: string[]) =>
    folder(
      id,
      title,
      hosts.map((host, index) => ({
        ...link(id + index, "https://" + host + ".example/docs/getting-started/" + index),
        title: host,
      })),
    );
  const a = section("a", "Orchid", ["lakes", "mountain"]);
  const b = section("b", "Zephyr", ["tulip", "coast"]);
  for (const data of [sample(source, a, b), sample(source, folder("parent", "Hobbies", [a, b]))]) {
    expect((await analyzeCleanup(data, t)).filter((row) => row.source === "s")).toEqual([]);
  }
});

it("still uses a distinct same-site route to suggest a populated sibling without visiting another branch", async () => {
  const page = (id: string) => ({
    ...link(id, "https://studio.test/pottery/glazes/" + id),
    title: "Article " + id,
  });
  const source = folder("s", "Links", [page("x")]);
  const target = folder("d", "Orchid", [page("a"), page("b")]);
  expect(await analyzeCleanup(sample(source, target), t)).toContainEqual(
    expect.objectContaining({ source: "s", target: "d" }),
  );
  expect(await analyzeCleanup(sample(source, folder("branch", "Archive", [target])), t)).toEqual(
    [],
  );
  expect(await analyzeCleanup(sample(source, { ...target, syncing: true }), t)).toEqual([]);
  expect(await analyzeCleanup(sample(source, target), t, ["Orchid"])).toEqual([]);
});

it("handles sparse imports without rebuilding the save ranker for every singleton", async () => {
  const data = sample(
    ...Array.from({ length: 400 }, (_, i) =>
      folder("folder" + i, "Shelf " + i, [
        {
          ...link("b" + i, "https://domain" + i + ".example/unique" + i),
          title: "Sample" + i,
        },
      ]),
    ),
  );
  let last = performance.now(),
    longest = 0;
  const checkpoint = async () => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
  };
  const rows = await analyzeCleanup(data, t, [], checkpoint);
  await checkpoint();
  expect(rows).toEqual([]);
  expect(longest).toBeLessThan(500);
}, 20000);

it("keeps corroborated content matches for an opaque sibling and skips a tied alternative", async () => {
  const source = folder("s", "Links", [
    { ...link("x", "https://studio.test/glaze/technique"), title: "Porcelain glaze" },
  ]);
  const target = (id: string, title: string) =>
    folder(
      id,
      title,
      ["one", "two"].map((part) => ({
        ...link(id + part, "https://" + part + ".test/" + id),
        title: "Porcelain glaze " + part,
      })),
    );
  const shelf = target("d", "Orchid");
  expect(await analyzeCleanup(sample(source, shelf), t)).toContainEqual(
    expect.objectContaining({ source: "s", target: "d" }),
  );
  expect(await analyzeCleanup(sample(source, shelf, target("e", "Zephyr")), t)).toEqual([]);
});

it("keeps an unmatched project out of a sibling that shares only its URL prefix", async () => {
  const page = (id: string) => ({
    ...link(id, "https://studio.test/pottery/glazes/" + id),
    title: "Article " + id,
  });
  const source = folder("s", "Client Gallery", [page("x")]);
  const target = folder("d", "Orchid", [page("a"), page("b")]);
  expect(await analyzeCleanup(sample(source, target), t)).toEqual([]);
});

it("cannot delete a user's last subfolder, including by approving several empty rows together", async () => {
  const a = folder("a", "Past");
  const b = folder("b", "Plans");
  const data = sample(
    folder("group", "Projects", [a, b]),
    folder("solo", "Research", [folder("last", "Drafts")]),
    folder("kept", "Art", [folder("delete", "Unused"), folder("inbox", "Inbox")]),
    folder("pop", "Learning", [folder("old", "Past"), link("bm")]),
    folder("top", "At root"),
  );
  const rows = await analyzeCleanup(data, t);
  const ids = rows.map((row) => row.source);
  expect(ids).not.toContain("last");
  expect(ids.filter((id) => id === "a" || id === "b")).toHaveLength(1);
  expect(ids).toEqual(expect.arrayContaining(["delete", "old", "top"]));
  expect(
    (await analyzeCleanup({ ...data, folders: [...data.folders].reverse() }, t))
      .map((row) => row.source)
      .sort(),
  ).toEqual(ids.sort());
});
