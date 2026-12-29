import { expect, it } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { rankCollections } from "./collection-graph";
import type { NativeCollection } from "./native-collections";

function group(name: string, topic: string, titles: string[], syncing = false) {
  const parentId = syncing ? "account" : "bar";
  const folders = titles.map((title, i) => {
    const id = name + i;
    return {
      id,
      title: id,
      parentId,
      syncing,
      children: [
        { id: id + "-page", title, parentId: id, syncing, url: "https://" + id + ".test/" },
      ],
    };
  });
  const proposal: NativeCollection = {
    name,
    parentId,
    crossRoot: false,
    members: folders.map(({ id }) => ({ id, topic })),
  };
  return { folders, proposal };
}

function library(...groups: ReturnType<typeof group>[]) {
  const folders = groups.flatMap((g) => g.folders);
  return projectTree(
    ["bar", "account"].map((id) => ({
      id,
      parentId: "0",
      title: id,
      syncing: id === "account",
      children: folders.filter((f) => f.parentId === id),
    })),
  );
}

it("counts an exclusive feature once even when many members share it", async () => {
  // All four pages share aperture within Photography. Rhythm occurs on
  // fewer pages overall but crosses collections, making it less distinctive.
  const photos = group("arts", "Photography", [
    "aperture landscape",
    "aperture portrait",
    "aperture lighting",
    "aperture exposure",
  ]);
  const music = group("music", "Music", ["rhythm guitar", "rhythm piano"]);
  const sports = group("sports", "Exercise", ["rhythm dance", "strength weights"]);
  const proposals = [music.proposal, photos.proposal, sports.proposal];
  const data = library(photos, music, sports);
  const { ranked, evidence } = await rankCollections(data, proposals);
  expect(ranked.map((g) => g.name)).toEqual(["arts", "music", "sports"]);
  expect(evidence.get("arts0")).toEqual({ sites: 4, topics: 1, crossings: 0 });
});

it("ignores repeated terms in other stores and rejects a group split between stores", async () => {
  const photos = group("arts", "Photography", ["aperture landscape", "aperture portrait"]);
  const music = group("music", "Music", ["rhythm guitar", "rhythm piano"]);
  const sports = group("sports", "Exercise", ["rhythm dance", "strength weights"]);
  const cloud = group("cloud", "Photography", ["aperture lens", "aperture camera"], true);
  const data = library(photos, music, sports, cloud);
  const { ranked } = await rankCollections(data, [
    music.proposal,
    cloud.proposal,
    photos.proposal,
    sports.proposal,
  ]);
  expect(ranked.indexOf(photos.proposal)).toBeLessThan(ranked.indexOf(music.proposal));
  await expect(rankCollections(data, [{ ...cloud.proposal, parentId: "bar" }])).rejects.toThrow(
    "stale",
  );
});
