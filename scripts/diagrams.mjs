import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { drawing } from "./diagram-ink.mjs";

const solid = "currentColor";
const dots = "url(#dots)";

function system({ narrow, width, path, box, label, arrow, folder }) {
  const left = narrow ? 6 : 14;
  const right = narrow ? 233 : 498;
  const start = narrow ? 123 : 240;
  const end = right - (narrow ? 10 : 24);
  label(left, 21, "CHROME");
  label(right, 21, narrow ? "FOLDSBY" : "FOLDSBY (on device)");

  const x = left + (narrow ? 0 : 65);
  const row = (y, input, output) => {
    arrow(start, end, y - 8, input);
    arrow(end, start, y + 37, output);
  };
  if (!narrow) {
    folder(left, 72, solid);
    path(`M${left + 10} 84v30h12m-12 -15h12`);
    box(left + 25, 94, 16, 10, dots);
    box(left + 25, 109, 16, 10, solid);
    box(left, 188, 43, 32);
    path(`M${left} 199h43m-37 -5h4m4 0h4m-11 15h20`);
    const grid = width - 104;
    for (let i = 0; i < 6; i++) {
      const cellX = grid + (i % 3) * 30,
        cellY = 65 + Math.floor(i / 3) * 30;
      box(cellX, cellY, 30, 30);
      box(cellX + 6, cellY + 7, 18, 16, i % 3 === 2 ? dots : solid);
    }
    for (let i = 0; i < 3; i++) {
      box(grid, 181 + i * 19, 12, 12, i === 0 ? solid : dots);
      box(grid + 19, 181 + i * 19, 70 - 17 * i, 12, i === 0 ? solid : dots);
    }
  }
  label(x, 81, "Bookmarks");
  label(x, 109, "and folders");
  label(right, 81, narrow ? "Review names" : "Review folder");
  label(right, 109, narrow ? "and groups" : "names and groups");
  row(91, "tree", narrow ? "edits" : "approved edits");
  label(x, 191, "Address bar");
  label(x, 219, "fb + Tab");
  label(right, 191, narrow ? "Search saved" : "Search by title,");
  label(right, 219, narrow ? "pages" : "path and topic");
  row(201, "query", "matches");
  if (narrow) label(left, 269, "Only approved edits reach Chrome.");
  return narrow ? 292 : 263;
}

function runtime({ narrow, width, path, box, center, down }) {
  const middle = width / 2;
  const column = middle / 2;
  const gap = narrow ? 6 : 12;
  const panel = (x, y, title, first, second) => {
    box(x - column + gap, y, column * 2 - gap * 2, 102);
    center(x, y + 22, title);
    center(x, y + 55, first);
    center(x, y + 80, second);
  };
  panel(column, 8, "CHROME", "Bookmark tree", "getTree()");
  panel(3 * column, 8, "LOCAL DATA", "Topics and tags", "Notes, keywords");
  path(`M${column} 110v25h${middle}v-25`);
  down(middle, 135, 162);
  box(gap, 163, width - gap * 2, 77);
  center(middle, 186, "loadLibrary()");
  center(
    middle,
    215,
    narrow ? "Build a snapshot in memory" : "Join native bookmarks with private context in memory",
  );
  path(`M${middle} 240v25M${column} 265h${middle}`);
  for (const x of [column, 3 * column]) down(x, 265, 292);
  panel(column, 293, "SERVICE WORKER", "Rank folders", "Omnibox search");
  panel(3 * column, 293, "REACT VIEWS", "Folder review", "Library search");
  return 406;
}

function storage({ narrow, box, label, arrow }) {
  const rows = [
    ["Chrome bookmarks", "Folders, titles and URLs", "none"],
    ["chrome.storage.local", "Rules, topics and folder keywords", solid],
    ["IndexedDB", "Notes, tags and page metadata", solid],
    ["chrome.storage.session", "Latest save and Undo journals", dots],
    ["Memory", "Search index and analysis graphs", dots],
  ];
  const step = narrow ? 75 : 46;
  rows.forEach(([name, contents, fill], i) => {
    const y = (narrow ? 19 : 25) + i * step;
    box(10, y - 10, 25, 20);
    if (fill !== "none") box(14, y - 6, 17, 12, fill);
    label(50, y, name);
    if (narrow) label(10, y + 28, contents);
    else {
      arrow(308, 354, y);
      label(377, y, contents);
    }
  });
  return step * rows.length;
}

function save({ narrow, width, path, center, arrow, box }) {
  const edge = narrow ? 35 : 55;
  const mid = width / 2;
  const end = width - edge;
  for (const [x, heading] of [
    [edge, "CHROME"],
    [mid, "FOLDSBY"],
    [end, "YOU"],
  ]) {
    center(x, 17, heading);
    path(`M${x} ${x === mid ? 72 : 37}V386`);
    box(x - 4, 382, 8, 8, solid);
  }
  arrow(end, edge, 72, "Save a new page");
  arrow(edge, mid, 116, "onCreated");
  box(mid - 7, 144, 14, 14, dots);
  center((mid + edge) / 2, 151, "Weak or tied");
  center((mid + end) / 2, 151, "No prompt");
  center((mid + edge) / 2, 187, "Clear match");
  arrow(mid, end, 202, narrow ? "Offer folder" : "Suggest a folder");
  arrow(end, mid, 246, narrow ? "Approve move" : "Approve the move");
  box(mid - 6, 274, 12, 12, solid);
  center((mid + edge) / 2, 280, narrow ? "Save position" : "Recheck and record position");
  arrow(mid, edge, 326, narrow ? "Move page" : "Move the bookmark");
  arrow(mid, end, 370, "Offer Undo");
  return 404;
}

function folders({ narrow, path, folder, label, arrow }) {
  function tree(x, y, after) {
    label(x, y, after ? "AFTER APPROVAL" : "BEFORE");
    const top = y + 38;
    folder(x, top);
    label(x + 34, top, "Bookmarks bar");
    const names = after
      ? [
          ["Design", 1],
          ["Photography", 1],
          ["Visual arts", 1, dots],
          ["Links", 2, solid],
          ["Saved", 2, solid],
        ]
      : [
          ["Design", 1],
          ["Links", 2, solid],
          ["Photography", 1],
          ["Saved", 2, solid],
        ];
    const step = 30;
    const root = x + 10;
    path(`M${root} ${top + 9}v81`);
    names.forEach(([name, depth, fill], i) => {
      const pos = top + (i + 1) * step,
        indent = x + depth * 34;
      if (depth === 2 && (!after || i === 3))
        path(`M${indent - 24} ${pos - 21}V${pos + (after ? step : 0)}`);
      path(`M${indent - 24} ${pos}h20`);
      folder(indent, pos, fill);
      label(indent + 32, pos, name);
    });
  }
  tree(narrow ? 46 : 26, 20, false);
  if (!narrow) arrow(315, 465, 114, "group");
  tree(narrow ? 46 : 512, narrow ? 232 : 20, true);
  return narrow ? 442 : 231;
}

function topics({ narrow, label, box, path, arrow }) {
  const trunk = narrow ? 19 : 333;
  const top = narrow ? 122 : 31;
  const step = 47;
  const mark = trunk + (narrow ? 21 : 37);
  label(10, 28, "A guide to load balancing");
  label(10, 62, "Folder keyword");
  label(10, 90, "System Design");
  if (narrow) {
    path(`M${trunk} 102V${top + 2 * step}`);
  } else {
    path(`M178 90H${trunk}M${trunk} ${top}v${2 * step}`);
  }
  const rows = [
    ["System Design", "keyword"],
    ["System architecture", "alias"],
    ["Software design", "parent"],
    ["Design Patterns", "sibling"],
  ];
  rows.forEach(([term, relation], i) => {
    const y = top + i * step;
    if (i < 3) arrow(trunk, mark - 5, y);
    box(mark, y - 7, 14, 14, i === 3 ? dots : solid);
    label(mark + 24, y, term);
    label(narrow ? 348 : 785, y, relation, "end");
  });
  return top + 3 * step + 28;
}

function search({ narrow, width, center, box, path, down, label }) {
  const mid = width / 2;
  label(mid - 131, 21, "fb");
  box(mid - 96, 6, 53, 30);
  center(mid - 69, 21, "Tab");
  label(mid - 27, 21, "system design");
  down(mid, 41, 69);
  box(narrow ? 13 : 160, 70, narrow ? 334 : 480, 66);
  center(mid, 90, "Match terms locally");
  center(mid, 116, "Rank matches, skip repeats");
  const offset = narrow ? 88 : 202;
  path(`M${mid} 136v24M${mid - offset} 160h${offset * 2}`);
  for (const x of [mid - offset, mid + offset]) down(x, 160, 188);
  center(mid - offset, 208, narrow ? "Pick a page" : "Select a saved page");
  center(mid + offset, 208, narrow ? "Review more" : "Select the review row");
  for (const x of [mid - offset, mid + offset]) down(x, 226, 254);
  center(mid - offset, 273, narrow ? "Check ID + URL" : "Verify the saved ID and URL");
  center(mid - offset, 300, narrow ? "Open if current" : "Open only if still current");
  center(mid + offset, 273, "Show results");
  center(mid + offset, 300, "in side panel");
  return 322;
}

function evidence({ narrow, box, label }) {
  const row = (x, y, total) => {
    const w = narrow ? 52 : 62;
    label(x, y, total === 3 ? "2 OF 3 PAGES MATCH" : "2 OF 4 PAGES MATCH");
    for (let i = 0; i < total; i++) {
      box(x + i * w, y + 25, w, 48);
      box(x + i * w + 7, y + 32, w - 14, 34, i < 2 ? solid : dots);
    }
    label(x, y + 104, total === 3 ? "Suggest System Design" : "Too little support");
  };
  row(12, 21, 3);
  row(narrow ? 12 : 427, narrow ? 171 : 21, 4);
  return narrow ? 298 : 148;
}

function grouping({ narrow, width, box, label, path }) {
  const left = narrow ? 9 : 16;
  const boundary = narrow ? 183 : 432;
  const right = width - left;
  for (const [x, end, fill, title, actions] of [
    [left, boundary - 4, solid, "Read only", ["Analysis", "Choose groups", "Review changes"]],
    [boundary, right, dots, "Move selected", ["Recheck plan", "Create parent", "Move folders"]],
  ]) {
    label(x, 20, title);
    path(`M${x} 36v16m0 -8H${end}m0 -8v16`);
    box(x, 58, end - x, 20, fill);
    path(`M${x + 6} 85l6 11h-12Z`, solid, "none");
    actions.forEach((action, i) => label(x + 19, 92 + i * 25, action));
  }
  return 165;
}

function benchmark({ narrow, width, box, path, label }) {
  // Aggregates from the eight-folder fixture in collection-analysis.test.ts.
  const span = narrow ? 41 : 95;
  const x = (width - 8 * span) / 2;
  const y = 44;
  label(x, 16, "Same 8 hidden pages");
  path(`M${x} ${y}h${span * 8}M${x} ${y - 8}v16M${x + 8 * span} ${y - 8}v16`);
  for (const [row, method, count] of [
    [0, "Site alone", 3],
    [1, "Site and topic graph", 7],
  ]) {
    const top = y + row * 85 + 43;
    label(x, top - 17, method);
    label(x + span * 8, top - 17, `${count}/8 (${(count / 8) * 100}%)`, "end");
    for (let i = 0; i < 8; i++) box(x + i * span, top, span - 2, 23, i < count ? solid : dots);
  }
  for (const [index, word, fill] of [
    [0, "Correct", solid],
    [1, "Missed", dots],
  ]) {
    const left = x + index * 160;
    box(left, 222, 20, 16, fill);
    label(left + 30, 230, word);
  }
  return 254;
}

const figures = {
  system: ["How Chrome and Foldsby exchange bookmarks and search results", system],
  runtime: ["Shared snapshot loader and its two consumers", runtime],
  storage: ["Where bookmark data lives in the browser", storage],
  save: ["A native Chrome save with and without a clear folder match", save],
  grouping: ["Read-only grouping review and approved Chrome writes", grouping],
  folders: ["Two existing folders grouped under Visual arts", folders],
  topics: ["Search terms inherited from a folder keyword", topics],
  search: ["Opening a result or reviewing more matches", search],
  evidence: ["Two matching pages in folders of different sizes", evidence],
  benchmark: ["Site matching compared with the site and topic graph", benchmark],
};

const target = new URL("../docs/diagrams/", import.meta.url);
const flags = process.argv.slice(2);
if (flags.some((flag) => flag !== "--check")) {
  throw new Error("Usage: node scripts/diagrams.mjs [--check]");
}
const check = flags.includes("--check");
if (!check) mkdirSync(target, { recursive: true });
for (const [name, [title, draw]] of Object.entries(figures)) {
  for (const narrow of [false, true]) {
    const canvas = drawing(narrow);
    const output = canvas.svg(title, draw(canvas));
    const file = new URL(name + (narrow ? "-narrow" : "") + ".svg", target);
    if (check) {
      if (readFileSync(file, "utf8") !== output) throw Error(`Stale diagram: ${file.pathname}`);
    } else writeFileSync(file, output);
  }
}
