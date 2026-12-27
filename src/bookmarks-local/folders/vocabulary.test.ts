import { expect, it } from "vitest";
import { collectPatterns, type Pattern } from "./patterns";
import { vocabulary } from "./vocabulary";

const count = (label: string, count = 2) => ({ label, count });
const pattern = (sites: Pattern["sites"], overrides: Partial<Pattern> = {}): Pattern => ({
  sites,
  pages: 3,
  terms: [],
  word: undefined,
  category: undefined,
  topic: undefined,
  ...overrides,
});

it.each([
  ["XD", "xd.adobe.com", "Adobe XD", "prototyping"],
  ["Figma", "www.figma.com", "Figma", "interface design"],
  ["gist", "gist.github.com", "GitHub Gists", "code snippets"],
  ["GitHubGist", "gist.github.com", "GitHub Gists", "code snippets"],
  ["Git_lab", "gitlab.com", "GitLab", "source control"],
  ["Github", "github.com", "GitHub", "version control"],
  ["npmtrend", "npmtrends.com", "npm trends", "package comparison"],
  ["You Tube", "youtu.be", "YouTube", "video"],
  ["stackOverflow", "es.stackoverflow.com", "Stack Overflow", "troubleshooting"],
  ["AskUbuntu", "askubuntu.com", "Ask Ubuntu", "Linux"],
  ["Stack Exchange", "dba.stackexchange.com", "Stack Exchange", "Q&A"],
  ["MDN", "developer.mozilla.org", "MDN Web Docs", "API reference"],
])("recognizes %s when corroborated by %s", (name, site, label, keyword) => {
  const evidence = pattern([count(site)]);
  const result = vocabulary(name, evidence);
  expect(result).toMatchObject({ label, support: 2, keywords: expect.arrayContaining([keyword]) });
  expect(vocabulary(label, evidence)).toEqual(result);
});

it.each([
  ["github.com", "Git & GitHub"],
  ["gitlab.com", "Git & GitLab"],
  ["bitbucket.org", "Git & Bitbucket"],
])("keeps Git in the name when %s dominates the folder", (site, label) => {
  const data = pattern([count(site, 4), count("elsewhere.com")], { pages: 6 });
  const result = vocabulary("Git", data);
  expect(result).toMatchObject({
    label,
    support: 4,
    keywords: expect.arrayContaining(["source control"]),
  });
  expect(vocabulary(label, data)).toEqual(result);
});

it("declines project names, empty labels and placeholders even if all pages share a platform", () => {
  const data = pattern([count("github.com", 3)]);
  for (const name of [
    "",
    "New folder",
    "Embroidery",
    "GitHub interviews",
    "git-2026",
    "Tools",
    "GitLab",
    "Gists",
  ]) {
    expect(vocabulary(name, data)).toBeUndefined();
  }
});

it.each([
  "github.com.example.org",
  "notgithub.com",
  "github-com.example.org",
  "github.io",
  "gitһub.com",
])("rejects a lookalike or unrelated hostname %s", (site) => {
  const data = pattern([count(site)]);
  expect(vocabulary("GitHub", data)).toBeUndefined();
  expect(vocabulary("Git", data)).toBeUndefined();
});

it("combines distinct sites for an existing collection without assuming a particular app", () => {
  const data = pattern([count("figma.com"), count("xd.adobe.com"), count("unrelated.com")], {
    pages: 6,
  });
  expect(vocabulary("Design-tools", data)).toMatchObject({
    label: "Design Tools",
    support: 4,
    keywords: expect.arrayContaining(["prototyping", "interface design"]),
  });
  expect(vocabulary("XD", data)).toBeUndefined();
});

it("requires two independent pages and two thirds support without summing overlapping signals", () => {
  const one = pattern([count("youtube.com", 1)], { pages: 1 });
  expect(vocabulary("YT", one)).toBeUndefined();
  const split = pattern([count("youtube.com")], {
    pages: 4,
    word: count("YouTube"),
    terms: [count("YouTube"), count("youtube.com")],
  });
  expect(vocabulary("YouTube", split)).toBeUndefined();
  expect(vocabulary("YouTube", { ...split, pages: 3 })?.support).toBe(2);
  const mixed = pattern([count("github.com"), count("gitlab.com")], { pages: 4 });
  expect(vocabulary("Git", mixed)).toBeUndefined();
});

it.each([
  ["MeanStack", "MEAN Stack", "Angular"],
  ["mern-stack", "MERN Stack", "React"],
])(
  "expands %s from an independently repeated phrase in different publications",
  async (name, label, framework) => {
    const pages = ["intro", "project", "patterns"].map((id) => ({
      id,
      title: label + " " + id,
      host: id + ".com",
      url: "https://" + id + ".com/article",
      folderName: name,
      folderPath: name,
      parentId: "one",
      dateAdded: 1,
    }));
    const data = (await collectPatterns(pages, new Set(["one"]))).get("one")!;
    expect(vocabulary(name, data)).toMatchObject({
      label,
      support: 3,
      keywords: expect.arrayContaining(["MongoDB", "Express", framework, "Node.js"]),
    });
  },
);

it("uses exact title brands where safe, without turning ordinary words or a broad topic into a brand", () => {
  expect(vocabulary("yt", pattern([], { word: count("YouTube") }))?.label).toBe("YouTube");
  expect(vocabulary("npmtrend", pattern([], { terms: [count("npm trends")] }))?.label).toBe(
    "npm trends",
  );
  expect(vocabulary("XD", pattern([], { word: count("XD") }))).toBeUndefined();
  expect(vocabulary("Mean", pattern([], { word: count("mean") }))).toBeUndefined();
  expect(vocabulary("GitHub", pattern([], { topic: count("Git") }))).toBeUndefined();
  expect(vocabulary("Git", pattern([], { word: count("GitHub") }))?.label).not.toBe("Git & GitHub");
});

it("distinguishes technical Q&A and API references from broad networks and unrelated products", () => {
  for (const [name, host] of [
    ["AskUbuntu", "askubuntu.com"],
    ["stackoverflow", "stackoverflow.com"],
    ["Stack Exchange", "unix.stackexchange.com"],
    ["MDN", "developer.mozilla.org"],
    ["jQuery API", "api.jquery.com"],
  ] as const) {
    expect(vocabulary(name, pattern([count(host)]))?.reference).toBe(true);
  }
  const ubuntu = vocabulary("AskUbuntu", pattern([count("askubuntu.com")]));
  expect(ubuntu?.keywords).toEqual(expect.arrayContaining(["Ubuntu", "Linux", "troubleshooting"]));
  const cooking = vocabulary("Stack Exchange", pattern([count("cooking.stackexchange.com")]));
  expect(cooking?.label).toBe("Stack Exchange");
  expect(cooking?.reference).toBeFalsy();
  expect(vocabulary("GitHub", pattern([count("github.com")]))?.reference).toBeFalsy();
});

it("keeps punctuation in a folder named after a host", () => {
  expect(vocabulary("git-hub.com", pattern([count("github.com")]))).toBeUndefined();
  expect(vocabulary("git-scm.com", pattern([count("git-scm.com")]))?.label).toBe("Git");
});

it("does not recycle a domain token as independent title evidence", async () => {
  const host = "figma.com.example.org";
  const pages = ["a", "b"].map((id) => ({
    id,
    title: id,
    host,
    url: "https://" + host + "/" + id,
    folderName: "Figma",
    folderPath: "Figma",
    parentId: "one",
    dateAdded: 1,
  }));
  const data = (await collectPatterns(pages, new Set(["one"]))).get("one")!;
  expect(vocabulary("Figma", data)).toBeUndefined();
});

it("distinguishes a stack acronym from the ordinary word and a generic label", () => {
  const data = pattern([], { word: count("MEAN", 3), terms: [count("MEAN", 3), count("stack")] });
  expect(vocabulary("MeanStack", data)?.label).toBe("MEAN Stack");
  expect(vocabulary("mean", pattern([], { word: count("mean") }))).toBeUndefined();
  expect(vocabulary("MeanStack", pattern([], { word: count("mean") }))).toBeUndefined();
});
