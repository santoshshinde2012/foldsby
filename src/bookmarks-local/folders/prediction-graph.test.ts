import { expect, it } from "vitest";
import { fitFolderPredictor } from "./folder-prediction";
import { createPredictionGraph } from "./prediction-graph";
import { singleSignals } from "./single-signals";

function page(site: string, title: string, path = "") {
  return singleSignals({ title, url: "https://" + site + ".test/" + path })!;
}

it("links unseen sibling topics through distinct examples in a parent category", async () => {
  const predict = await fitFolderPredictor(
    new Map([
      ["one", [page("alto", "React"), page("bravo", "Vue")]],
      ["two", [page("cedar", "Docker"), page("drift", "Kubernetes")]],
      ["three", [page("elm", "PostgreSQL"), page("fjord", "MySQL")]],
    ]),
  );
  for (const [title, folderId] of [
    ["Angular", "one"],
    ["Terraform", "two"],
    ["SQLite", "three"],
  ] as const)
    expect(predict(page("unknown", title))).toEqual({ folderId, baselineId: undefined });
});

it("distinguishes a recurring resource type from its subject on unrelated sites", async () => {
  const predict = await fitFolderPredictor(
    new Map([
      ["one", [page("alto", "Piano screencast"), page("birch", "Webinar on sketching")]],
      ["two", [page("cedar", "Pottery handbook"), page("delta", "Sailing manual")]],
      ["three", [page("elm", "Python tutorial"), page("fjord", "French lecture")]],
    ]),
  );
  for (const [title, folderId] of [
    ["Wildlife video", "one"],
    ["Embroidery reference", "two"],
    ["Knitting course", "three"],
  ] as const)
    expect(predict(page("unknown", title))).toEqual({ folderId, baselineId: undefined });
});

it("does not infer a collection from one host, a single child topic or a minority role", async () => {
  const predict = await fitFolderPredictor(
    new Map([
      ["one", [page("alto", "Ruby video"), page("alto", "Editing screencast")]],
      ["two", [page("birch", "Vue"), page("cedar", "Vue")]],
      [
        "three",
        [
          page("delta", "Ceramics podcast"),
          page("elm", "Music"),
          page("fjord", "Bread recipe"),
          page("green", "Travel"),
          page("hill", "Photography"),
        ],
      ],
    ]),
  );
  for (const title of ["Webinar", "Angular", "Audio"])
    expect(predict(page("unknown", title)).folderId).toBeUndefined();
});

it("keeps ambiguous sibling and format paths tied independent of iteration order", async () => {
  const training = new Map([
    ["one", [page("ash", "Docker webinar"), page("beech", "Kubernetes video")]],
    ["two", [page("cedar", "Docker webinar"), page("dune", "Kubernetes video")]],
    ["three", [page("elm", "Pottery"), page("fog", "Fishing")]],
  ]);
  for (const data of [training, new Map([...training].reverse())]) {
    const predict = await fitFolderPredictor(data);
    for (const title of ["Terraform", "Screencast"])
      expect(predict(page("unknown", title)).folderId).toBeUndefined();
  }
});

it("does not use a broader parent to break a direct tie or overturn a site match", async () => {
  const predict = await fitFolderPredictor(
    new Map([
      ["one", [page("ash", "Docker"), page("beech", "Kubernetes")]],
      ["two", [page("ash", "React"), page("dune", "Vue")]],
    ]),
  );
  expect(predict(page("ash", "Terraform")).folderId).toBeUndefined();
  expect(predict(page("beech", "Angular")).folderId).toBe("one");
});

it("requires different, consistently shared title and path terms for specialist evidence", () => {
  const graph = createPredictionGraph(2, 128);
  graph.add("a", 2, page("ash", "Docker registry", "images"), "Docker");
  graph.add("a", 2, page("birch", "Docker registry", "images"), "Docker");
  graph.add("b", 2, page("elm", "React", "react"), "React");
  graph.add("b", 2, page("dune", "React", "react"), "React");
  const direct = new Map([
    ["a", 1],
    ["b", 2],
  ]);
  expect(
    graph.evidence(page("new", "Docker registry", "images"), "Docker", direct).get("a"),
  ).toBeGreaterThan(0);
  expect(graph.evidence(page("new", "Docker registry", "network"), "Docker", direct).size).toBe(0);
  expect(graph.evidence(page("new", "React", "react"), "React", direct).size).toBe(0);
  expect(graph.evidence(page("new", "Docker registry", "images"), "Other", direct).size).toBe(0);
});

it("discards an entire high-degree resource node including early owners", () => {
  const graph = createPredictionGraph(4, 2);
  const query = page("new", "screencast");
  graph.add("other", 1, page("ash", "Baking"));
  for (const id of ["a", "b", "c"]) {
    graph.add(id, 2, page("moss", "video"));
    graph.add(id, 2, page("lily", "webinar"));
    expect(graph.evidence(query, undefined, new Map()).size).toBe(
      id === "c" ? 0 : id === "b" ? 2 : 1,
    );
  }
});

it("uses the strongest corroborated path once and ignores query strings and copied terms", () => {
  const graph = createPredictionGraph(2, 128);
  graph.add("one", 2, page("pine", "Video workshop"));
  graph.add("one", 2, page("oak", "Webinar lecture"));
  graph.add("two", 1, page("elm", "Watercolors"));
  const score = (title: string, path = "") =>
    graph.evidence(page("unknown", title, path), undefined, new Map()).get("one");
  expect(score("Screencast")).toBeGreaterThan(0);
  expect(score("Screencast course", "screencast")).toBe(score("Screencast"));
  expect(score("Paint", "?topic=video#tutorial")).toBeUndefined();
});

it("does not treat a copied multiword title as independent path evidence", () => {
  const graph = createPredictionGraph(3, 128);
  for (const site of ["ash", "birch"]) {
    graph.add("copied", 2, page(site, "Docker registry", "docker-registry"), "Docker");
    graph.add("distinct", 2, page(site, "Docker registry", "images"), "Docker");
  }
  graph.add("other", 1, page("elm", "Watercolors"));
  const direct = new Map([
    ["copied", 1],
    ["distinct", 1],
  ]);
  // A copied path in training cannot match even an independent query path.
  expect(graph.evidence(page("new", "Docker", "registry"), "Docker", direct).size).toBe(0);
  // A copied path in the query cannot match even an independent training path.
  expect(graph.evidence(page("new", "Docker images", "docker-images"), "Docker", direct).size).toBe(
    0,
  );
});
