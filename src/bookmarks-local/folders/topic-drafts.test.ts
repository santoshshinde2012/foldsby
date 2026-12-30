import { describe, expect, it } from "vitest";
import type { Topic } from "../../lib/bookmarks/topic-catalog";
import { draftFor, planTopic, removeTopic, topicRows } from "./topic-drafts";

const root: Topic = { name: "Engineering", aliases: ["Eng"] };
const branch: Topic = { name: "Data", aliases: ["Analytics"], parent: root.name };
const leaf: Topic = { name: "SQL", aliases: [], parent: branch.name };
const catalog = [leaf, branch, root];

describe("editing local topics", () => {
  it("orders the tree from the roots and rules out cycles in the parent picker", () => {
    const rows = topicRows(catalog, branch);
    expect(rows.map(({ path }) => path)).toEqual([
      "Engineering",
      "Engineering / Data",
      "Engineering / Data / SQL",
    ]);
    expect(rows.filter((row) => row.canParent).map((row) => row.topic)).toEqual([root]);
    expect(topicRows(catalog).every((row) => row.canParent)).toBe(true);
  });

  it("adds a nested topic, normalizing names and localized comma separators", () => {
    const result = planTopic(catalog, undefined, {
      ...draftFor(),
      name: "  API   design ",
      aliases: "SDK, HTTP，REST、gRPC، SOAP",
      parent: root.name,
    });
    expect(result?.selected).toEqual({
      name: "API design",
      aliases: ["SDK", "HTTP", "REST", "gRPC", "SOAP"],
      parent: root.name,
    });
    expect(result?.topics).toEqual([...catalog, result?.selected]);
  });

  it("keeps previous names searchable and redirects direct children on rename", () => {
    const draft = { ...draftFor(branch), name: "Data science" };
    expect(planTopic(catalog, branch, draft)?.topics).toEqual([
      { ...leaf, parent: draft.name },
      { ...branch, name: draft.name, aliases: ["Analytics", "Data"] },
      root,
    ]);
    expect(planTopic(catalog, branch, { ...draft, keepName: false })?.selected?.aliases).toEqual([
      "Analytics",
    ]);
    expect(leaf.parent).toBe("Data");
    expect(branch.aliases).toEqual(["Analytics"]);
  });

  it("never adds duplicate aliases during a rename", () => {
    expect(
      planTopic(catalog, branch, { ...draftFor(branch), name: "DATA" })?.selected?.aliases,
    ).toEqual(["Analytics"]);
    expect(
      planTopic(catalog, branch, {
        ...draftFor(branch),
        name: "Data science",
        aliases: "data",
      })?.selected?.aliases,
    ).toEqual(["data"]);
  });

  it("rejects cycles and duplicate aliases without replacing the draft", () => {
    const draft = draftFor(root);
    expect(planTopic(catalog, root, { ...draft, parent: leaf.name })).toBeNull();
    expect(planTopic(catalog, root, { ...draft, aliases: "analytics" })).toBeNull();
    expect(planTopic(catalog, root, { ...draft, name: "?" })).toBeNull();
  });

  it("promotes direct children on deletion and allows an empty catalog", () => {
    expect(removeTopic(catalog, branch)).toEqual([{ ...leaf, parent: root.name }, root]);
    expect(removeTopic(catalog, root)).toStrictEqual([
      leaf,
      { name: branch.name, aliases: branch.aliases },
    ]);
    expect(removeTopic([root], root)).toEqual([]);
    expect(branch.parent).toBe(root.name);
  });
});
