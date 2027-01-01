import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { withTopics } from "../../lib/bookmarks/topic-index";
import { analyzeLibrary, initiallySkipped } from "./analysis";

const topics = [
  { name: "Design", aliases: ["Creative"] },
  { name: "Lettering", aliases: ["Calligraphy", "Brushwork"], parent: "Design" },
  { name: "Books", aliases: ["Reading"] },
];
function library(titles: string[], destinations = ["Creative"], name = "Misc") {
  const data = projectTree([
    {
      id: "0",
      title: "",
      syncing: false,
      children: [
        {
          id: "1",
          parentId: "0",
          title: "Bookmarks bar",
          syncing: false,
          children: [
            ...destinations.map((title, i) => ({
              id: "p" + i,
              parentId: "1",
              title,
              syncing: false,
              children: [],
            })),
            {
              id: "f",
              parentId: "1",
              title: name,
              syncing: false,
              children: titles.map((title, i) => ({
                id: "a" + i,
                parentId: "f",
                title,
                url: "https://workshop.test/" + i,
                syncing: false,
              })),
            },
          ],
        },
      ],
    },
  ]);
  return {
    ...data,
    topics,
    contexts: new Map<string, string>(),
    bookmarks: withTopics(data.bookmarks, topics),
  };
}
const examples = ["Calligraphy exercises", "Brushwork masterclass"];
it("proposes the user's canonical name and existing broader sibling, opt-in", async () => {
  const rows = await analyzeLibrary(library(examples), "en");
  expect(rows[0]).toMatchObject({
    id: "f",
    name: "Lettering",
    parentId: "p0",
    subject: "Lettering",
    support: 2,
  });
  const skipped = initiallySkipped(rows);
  expect(skipped.has("f:name")).toBe(true);
  expect(skipped.has("f:parentId")).toBe(true);
});
it("never guesses between ambiguous parent folders or crosses sync boundaries", async () => {
  const ambiguous = library(examples, ["Creative", "Design"]);
  expect((await analyzeLibrary(ambiguous, "en"))[0]?.parentId).toBeUndefined();
  const other = library(examples);
  other.folders.find((f) => f.id === "p0")!.syncing = true;
  expect((await analyzeLibrary(other, "en"))[0]?.parentId).toBeUndefined();
});
it("does not treat ties, duplicate URLs or inherited labels as independent support", async () => {
  const duplicate = library(examples);
  duplicate.bookmarks[1]!.url = duplicate.bookmarks[0]!.url;
  const inherited = library(["Independent", "Studies"]);
  inherited.bookmarks = withTopics(
    inherited.bookmarks.map((b) => ({ ...b, folderContext: "Calligraphy" })),
    topics,
  );
  const privateOnly = library(["Independent", "Studies"]);
  privateOnly.bookmarks = withTopics(
    privateOnly.bookmarks.map((b) => ({
      ...b,
      note: "Calligraphy",
      pageMeta: "Brushwork",
      url: b.url + "/lettering",
    })),
    topics,
  );
  expect(privateOnly.bookmarks.every((b) => b.topicNames?.includes("Lettering"))).toBe(true);
  for (const data of [
    duplicate,
    inherited,
    privateOnly,
    library(examples.map((t) => t + " Reading")),
  ]) {
    const row = (await analyzeLibrary(data, "en"))[0];
    expect(row?.name).not.toBe("Lettering");
    expect(row?.name).not.toBe("Books");
    expect(row?.parentId).toBeUndefined();
  }
});
it("respects a deliberately named folder while suggesting a local keyword", async () => {
  const row = (await analyzeLibrary(library(examples, ["Design"], "My apprenticeship"), "en"))[0];
  expect(row?.name).toBeUndefined();
  expect(row?.parentId).toBeUndefined();
  expect(row?.context).toContain("Lettering");
});

it("counts distinct catalog labels independently even when their compatibility forms match", async () => {
  const data = library(["AI and ＡＩ", "Unrelated"]);
  const catalog = [
    { name: "AI", aliases: [] },
    { name: "ＡＩ", aliases: [] },
  ];
  const bookmarks = withTopics(data.bookmarks, catalog);
  expect(bookmarks[0]?.namingTopicNames).toEqual(["AI", "ＡＩ"]);
  const rows = await analyzeLibrary({ ...data, topics: catalog, bookmarks }, "en");
  expect(rows.some((row) => row.personal)).toBe(false);
});

it.each(["Developer", "Calligraphy"])(
  "uses a reviewed personal subject for the broad name or alias %s",
  async (name) => {
    const rows = await analyzeLibrary(library(examples, ["Design"], name), "en");
    expect(rows[0]).toMatchObject({ name: "Lettering", personal: true, support: 2 });
    expect(initiallySkipped(rows)).toContain("f:name");
  },
);
