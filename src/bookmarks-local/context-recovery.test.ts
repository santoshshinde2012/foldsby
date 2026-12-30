import { expect, it } from "vitest";
import { searchBookmarks, type ManagerBookmark } from "../lib/bookmarks/search";
import { withTopics } from "../lib/bookmarks/topic-index";
import { withLinkContext } from "./link-context";
import { suggestTopics } from "./auto-topics";

function link(url: string, title: string): ManagerBookmark {
  return {
    title,
    url,
    host: new URL(url).hostname,
    id: "1",
    folderName: "Misc",
    folderPath: "Bar / Misc",
    parentId: "3",
    dateAdded: 0,
  };
}

it.each([
  ["chrome://inspect/#devices", "Devices", "Developer tools"],
  ["chrome://net-internals/#dns", "Browser", "Network diagnostics"],
  ["http://203.0.113.8:8080/redacted", "Atlas API", "API"],
  [
    "https://198.51.100.23/private/settings?token=example",
    "Atlas - staging - Front End",
    "Frontend",
  ],
  ["https://192.0.2.11/", "Demo", "IP address"],
  ["http://203.0.113.41/", "Atlas - staging - Front End ", "Web interface"],
  ["http://203.0.113.42/", "  Atlas  Back-end ", "Server side"],
  ["http://203.0.113.43/", "Atlas API ", "Application programming interface"],
  ["http://100.64.0.7/", "Atlas API", "IP address"],
  ["https://shoporchard.test/", "Shop-Orchard", "Online stores"],
  ["https://shop-petal.test/", "Shop Petal", "Storefront"],
  ["https://www.orchard-store.co.uk/", "Orchard Store", "Shopping"],
])(
  "supports a search-only cue for %s and does not change native or personal data",
  (url, title, term) => {
    const source = Object.freeze(link(url, title));
    const [entry] = withLinkContext([source]);
    expect(entry?.suggestedKeywords).toContain(term);
    expect(searchBookmarks([entry!], '"' + term + '"').map((hit) => hit.bm.id)).toEqual(["1"]);
    expect(entry?.topicTerms).not.toMatch(
      /redacted|atlas|8080|devices|secret|example|orchard|198\.51|token|staging/iu,
    );
    expect(entry?.namingTopicNames).toBeUndefined();
    expect(entry?.directTopicNames).toBeUndefined();
    expect(entry?.tags).toBeUndefined();
    expect(withLinkContext([entry!])).toEqual([entry]);
    expect(source).not.toHaveProperty("topicTerms");
  },
);

it.each([
  "chrome://unknown/inspect",
  "chrome://inspect.example/",
  "chrome://bookmarks/",
  "chrome://user@inspect/",
  "chrome-extension://inspect/",
  "http://user:pass@203.0.113.8/",
  "http://127.0.0.1/",
  "http://0.0.0.0/",
  "http://169.254.1.1/",
  "http://10.0.0.9/",
  "file:///tmp/frontend",
])("never assigns an application role from unsupported or private origins %s", (url) => {
  const [entry] = withLinkContext([link(url, "Orchard API")]);
  expect(entry?.suggestedKeywords?.join(" ") ?? "").not.toMatch(
    /Developer tools|API|Backend|Frontend|IP address/i,
  );
});

it.each([
  "https://example.org/private API",
  "key=token API",
  "Account@example.org API",
  "private?session=frontend",
  "account / API",
  "Secret API",
  "API access token",
  "token - Front End",
  "Confidential: API",
  "User conference frontend guidelines",
  "Hidden\nAPI",
  "https://host.local/Admin - Front End",
  "hello #API",
])("never derives an IP role from sensitive or ambiguous labels %s", (title) => {
  const [entry] = withLinkContext([
    link("https://203.0.113.7:9090/api?client=frontend#API", title),
  ]);
  expect(entry?.suggestedKeywords).toEqual(["IP address"]);
});

it.each([
  ["https://workshop.test/", "Workshop"],
  ["https://shoporchard.test/", "Shop news"],
  ["https://shoporchard.test/guide", "Shop-Orchard"],
  ["https://shoporchard.test/?q=shop", "Shop-Orchard"],
  ["https://shoporchard.other.test/", "Shop-Orchard"],
  ["https://shoporchard.github.io/", "Shop-Orchard"],
  ["https://orchard.test/", "My shop list"],
  ["https://shoporchard.test/", "Shop Orchard journalism"],
  ["https://shoporchard.test/", "user@shop-orchard.test"],
])("does not tag unrelated pages as stores on %s", (url, title) => {
  const [entry] = withLinkContext([link(url, title)]);
  expect(entry?.suggestedKeywords?.join(" ") ?? "").not.toMatch(/shopping|online stores/i);
});
it("prioritizes explicit choices, refreshes removed hints and never generates personal topics from restricted links", () => {
  const source = link("https://198.51.100.23/service", "Atlas API");
  const [indexed] = withLinkContext([source]);
  expect(suggestTopics([indexed!], [])).toEqual([]);
  const [edited] = withLinkContext([{ ...indexed!, title: "Dashboard" }]);
  expect(edited?.topicTerms).toBe("ip address");
  const [manual] = withLinkContext(
    withTopics([{ ...indexed!, tags: ["Demos"] }], [{ name: "Demos", aliases: [] }]),
  );
  expect(manual?.suggestedKeywords).toBeUndefined();
  expect(manual?.topicTerms).toBe("demos");
});
