import { hostOf, searchBookmarks, type ManagerBookmark } from "./search";

export const SEARCH_FIXTURE_MARK = "foldsby-search-fixture-do-not-ship";

interface SearchCase {
  query: string;
  expectId: string;
}

const rows: {
  id: string;
  title: string;
  url: string;
  folder: string;
  note?: string;
  tags?: string[];
  keywords?: string;
}[] = [
  {
    id: "kyoto",
    title: "Kyoto rail pass",
    url: "https://travel.example/kyoto-rail",
    folder: "Travel",
    tags: ["japan"],
  },
  {
    id: "lisbon",
    title: "Lisbon neighborhoods",
    url: "https://travel.example/lisbon",
    folder: "Travel",
  },
  {
    id: "pasta",
    title: "Weeknight tomato pasta",
    url: "https://cook.example/pasta",
    folder: "Cooking",
    note: "Use canned tomatoes",
  },
  {
    id: "bread",
    title: "Sourdough starter",
    url: "https://cook.example/sourdough",
    folder: "Cooking",
  },
  {
    id: "budget",
    title: "Monthly budget template",
    url: "https://money.example/budget",
    folder: "Finance",
    tags: ["money"],
  },
  { id: "ira", title: "Roth IRA limits", url: "https://money.example/ira", folder: "Finance" },
  { id: "sleep", title: "Sleep schedule", url: "https://health.example/sleep", folder: "Health" },
  {
    id: "run",
    title: "Beginner strength training",
    url: "https://health.example/strength",
    folder: "Health",
  },
  {
    id: "coat",
    title: "Winter coat reviews",
    url: "https://shop.example/coats",
    folder: "Shopping",
  },
  {
    id: "laptop",
    title: "Laptop buying guide",
    url: "https://shop.example/laptops",
    folder: "Shopping",
  },
  { id: "brief", title: "Morning briefing", url: "https://news.example/briefing", folder: "News" },
  { id: "react", title: "Thinking in React", url: "https://react.dev/learn", folder: "React" },
  { id: "hooks", title: "Custom hooks patterns", url: "https://react.dev/hooks", folder: "React" },
  {
    id: "kube",
    title: "Pod lifecycle",
    url: "https://kubernetes.io/docs/pods",
    folder: "Kubernetes",
    keywords: "cluster orchestration",
  },
  { id: "py", title: "pytest fixtures", url: "https://docs.python.org/fixtures", folder: "Python" },
  { id: "ja", title: "京都の桜の見頃", url: "https://jp.example/sakura", folder: "旅行" },
  { id: "de", title: "Kartoffelsuppe Rezept", url: "https://de.example/suppe", folder: "Kochen" },
  { id: "es", title: "Billetes de tren AVE", url: "https://es.example/ave", folder: "Viajes" },
  { id: "fr", title: "Tarte aux pommes", url: "https://fr.example/tarte", folder: "Cuisine" },
  {
    id: "notes",
    title: "Quarterly goals",
    url: "https://work.example/goals",
    folder: "Work",
    note: "Hiring plan for support",
  },
  { id: "garden", title: "Tomato pruning", url: "https://garden.example/tomato", folder: "Garden" },
  { id: "noise1", title: "Field guide 1", url: "https://misc.example/1", folder: "Inbox" },
  { id: "noise2", title: "Field guide 2", url: "https://misc.example/2", folder: "Inbox" },
  { id: "noise3", title: "Saved article", url: "https://misc.example/3", folder: "Inbox" },
];

const DISTRACTORS: ManagerBookmark[] = Array.from({ length: 280 }, (_, index) => {
  const title = index % 7 === 0 ? `Guide notes ${index}` : `Saved page ${index}`;
  const url = `https://misc.example/item-${index}`;
  return {
    id: `d${index}`,
    title,
    url,
    host: "misc.example",
    parentId: "inbox",
    folderName: "Inbox",
    folderPath: "Other bookmarks / Inbox",
    dateAdded: 1_700_000_100_000 + index,
    ...(index % 11 === 0 ? { note: "react hooks travel tomato guide" } : {}),
  };
});

export const SEARCH_LIBRARY: ManagerBookmark[] = [
  ...rows.map((row, index) => ({
    id: row.id,
    title: row.title,
    url: row.url,
    host: hostOf(row.url),
    parentId: row.folder,
    folderName: row.folder,
    folderPath: `Other bookmarks / ${row.folder}`,
    dateAdded: 1_700_000_000_000 + index,
    ...(row.note ? { note: row.note } : {}),
    ...(row.tags ? { tags: row.tags } : {}),
    ...(row.keywords ? { folderContext: row.keywords } : {}),
  })),
  ...DISTRACTORS,
];

const CASES: SearchCase[] = [
  { query: "kyoto rail", expectId: "kyoto" },
  { query: "neighborhoods", expectId: "lisbon" },
  { query: "canned tomatoes", expectId: "pasta" },
  { query: "sourdough", expectId: "bread" },
  { query: "roth ira", expectId: "ira" },
  { query: "budget template", expectId: "budget" },
  { query: "sleep schedule", expectId: "sleep" },
  { query: "strength training", expectId: "run" },
  { query: "winter coat", expectId: "coat" },
  { query: "laptop", expectId: "laptop" },
  { query: "briefing", expectId: "brief" },
  { query: "react hooks", expectId: "hooks" },
  { query: "pod lifecycle", expectId: "kube" },
  { query: "orchestration", expectId: "kube" },
  { query: "pytest", expectId: "py" },
  { query: "京都", expectId: "ja" },
  { query: "kartoffelsuppe", expectId: "de" },
  { query: "billetes tren", expectId: "es" },
  { query: "tarte pommes", expectId: "fr" },
  { query: "hiring plan", expectId: "notes" },
  { query: "tomato pruning", expectId: "garden" },
  { query: "japan", expectId: "kyoto" },
  { query: "buying guide", expectId: "laptop" },
  { query: "rail pass", expectId: "kyoto" },
  { query: "hooks patterns", expectId: "hooks" },
  { query: "cluster", expectId: "kube" },
];

export interface SearchEvalReport {
  cases: number;
  top1: number;
  top3: number;
  mrr: number;
  medianMs: number;
}

export function evaluateSearch(repeats = 15): SearchEvalReport {
  let top1 = 0;
  let top3 = 0;
  let mrr = 0;
  for (const item of CASES) {
    const hits = searchBookmarks(SEARCH_LIBRARY, item.query).map((row) => row.bm.id);
    const rank = hits.indexOf(item.expectId);
    if (rank === 0) top1 += 1;
    if (rank >= 0 && rank < 3) top3 += 1;
    if (rank >= 0) mrr += 1 / (rank + 1);
  }
  searchBookmarks(SEARCH_LIBRARY, "react hooks");
  const samples: number[] = [];
  for (let i = 0; i < repeats; i++) {
    const start = performance.now();
    searchBookmarks(SEARCH_LIBRARY, "react hooks");
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return {
    cases: CASES.length,
    top1: top1 / CASES.length,
    top3: top3 / CASES.length,
    mrr: mrr / CASES.length,
    medianMs: samples[Math.floor(samples.length / 2)]!,
  };
}
