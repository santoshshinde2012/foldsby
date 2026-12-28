import { hostOf, searchBookmarks, type ManagerBookmark } from "./search";

/** Present only in evaluation fixtures. The store package must not contain it. */
export const SEARCH_HARD_FIXTURE_MARK = "foldsby-search-hard-fixture-do-not-ship";

interface SearchCase {
  query: string;
  expectId: string;
}

function row(
  id: string,
  title: string,
  url: string,
  extra: Partial<ManagerBookmark> = {},
): ManagerBookmark {
  return {
    id,
    title,
    url,
    host: hostOf(url),
    parentId: extra.parentId ?? "inbox",
    folderName: extra.folderName ?? "Inbox",
    folderPath: extra.folderPath ?? "Other bookmarks / Inbox",
    dateAdded: extra.dateAdded ?? 1_700_000_000_000,
    ...extra,
  };
}

const FOCUSED: ManagerBookmark[] = [
  row("orchid-short", "Orchid care", "https://hard-orchid.example/care", {
    dateAdded: 1_700_000_000_000,
  }),
  row(
    "orchid-long",
    "Orchid care notes from the greenhouse journal volume twelve with extra commentary",
    "https://hard-orchid.example/journal",
    { dateAdded: 1_800_000_000_000 },
  ),
  row("backup-repeat", "Restore checklist", "https://hard-backup.example/repeat", {
    note: "backup backup backup backup restore steps",
    dateAdded: 1_700_000_000_100,
  }),
  row("backup-once", "Restore checklist copy", "https://hard-backup.example/once", {
    note: "backup restore steps",
    dateAdded: 1_800_000_000_100,
  }),
  row("rare-quokka", "Quokka habitat survey", "https://hard-quokka.example/survey", {
    dateAdded: 1_700_000_000_200,
  }),
  row("common-notes", "Weekly notes digest", "https://hard-notes.example/digest", {
    dateAdded: 1_800_000_000_200,
  }),
  row("python-focus", "Python packaging", "https://hard-python.example/packaging", {
    note: "python python python wheels",
    dateAdded: 1_700_000_000_300,
  }),
  row("python-aside", "Release notes", "https://hard-python.example/aside", {
    note: "mentions python once among other tools",
    dateAdded: 1_800_000_000_300,
  }),
  row("hooks-deep", "Custom hooks patterns", "https://hard-hooks.example/deep", {
    tags: ["hooks", "hooks", "react"],
    dateAdded: 1_700_000_000_400,
  }),
  row("hooks-skim", "Team hooks mention", "https://hard-hooks.example/skim", {
    tags: ["hooks"],
    dateAdded: 1_800_000_000_400,
  }),
  row("kyoto-focus", "Kyoto rail pass", "https://hard-kyoto.example/pass", {
    dateAdded: 1_700_000_000_500,
  }),
  row(
    "kyoto-aside",
    "Travel notes dump with kyoto mentioned beside many cities",
    "https://hard-kyoto.example/dump",
    {
      dateAdded: 1_800_000_000_500,
    },
  ),
];

const DISTRACTORS: ManagerBookmark[] = Array.from({ length: 240 }, (_, index) =>
  row(
    `hard-d${index}`,
    index % 5 === 0 ? `Weekly notes ${index}` : `Saved page ${index}`,
    `https://hard-misc.example/item-${index}`,
    {
      dateAdded: 1_700_000_100_000 + index,
      ...(index % 9 === 0 ? { note: "notes digest backup python hooks" } : {}),
    },
  ),
);

export const SEARCH_HARD_LIBRARY: ManagerBookmark[] = [...FOCUSED, ...DISTRACTORS];

const CASES: SearchCase[] = [
  { query: "orchid care", expectId: "orchid-short" },
  { query: "backup restore", expectId: "backup-repeat" },
  { query: "quokka", expectId: "rare-quokka" },
  { query: "python packaging", expectId: "python-focus" },
  { query: "hooks patterns", expectId: "hooks-deep" },
  { query: "kyoto rail", expectId: "kyoto-focus" },
  { query: "python", expectId: "python-focus" },
  { query: "backup", expectId: "backup-repeat" },
];

export interface SearchHardEvalReport {
  cases: number;
  top1: number;
  top3: number;
  mrr: number;
}

export function evaluateSearchHard(): SearchHardEvalReport {
  let top1 = 0;
  let top3 = 0;
  let mrr = 0;
  for (const item of CASES) {
    const hits = searchBookmarks(SEARCH_HARD_LIBRARY, item.query).map((hit) => hit.bm.id);
    const rank = hits.indexOf(item.expectId);
    if (rank === 0) top1 += 1;
    if (rank >= 0 && rank < 3) top3 += 1;
    if (rank >= 0) mrr += 1 / (rank + 1);
  }
  return {
    cases: CASES.length,
    top1: top1 / CASES.length,
    top3: top3 / CASES.length,
    mrr: mrr / CASES.length,
  };
}
