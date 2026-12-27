import { tokenize } from "../../shared/bookmarks";
import type { CleanupProfile } from "./cleanup-signals";

interface Merge {
  source: CleanupProfile;
  target: CleanupProfile;
  reason: "names" | "pages" | "overlap";
}

const placeholder =
  /^(?:new folder|untitled(?: folder)?|misc|folder|bookmark|link|other|unsorted|collection)$/u;
const qualifier =
  /^(?:doc|reference|guide|tutorial|resource|link|bookmark|learn|learning|note|collection)$/u;
const identifier = /[+#\p{N}]|\b(?:project|client|account|workspace|team|work|personal|archive)\b/u;

// Unlike search, keep word order, short identifiers and meaningful symbols:
// Project A and Project B, or C and C++, cannot share a merge key.
function label(name: string) {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\band\b/gu, " ")
    .replace(/[\s_./,:&|–—-]+/gu, " ")
    .trim()
    .replace(/\b(front|back) end\b/gu, "$1end")
    .replace(/\b(react|node|vue|next) js\b/gu, "$1js")
    .split(" ")
    .map((word) => {
      if (/^(?:docs?|documentation)$/u.test(word)) return "doc";
      if (/^refs?$/u.test(word)) return "reference";
      return /^[a-z]{4,}s$/u.test(word) ? (tokenize(word)[0] ?? word) : word;
    })
    .join(" ");
}

function dominant(values: ReadonlyMap<string, number>, total: number) {
  for (const [name, count] of values) if (count * 3 >= total * 2) return name;
  return undefined;
}

function describe(profile: CleanupProfile) {
  const { folder, urls, topics, categories, hosts } = profile;
  const name = label(folder.name);
  const subject = name
    .split(" ")
    .filter((word) => !qualifier.test(word))
    .join(" ");
  const topic = dominant(topics, urls.size);
  const scope = JSON.stringify([folder.parentId, folder.syncing]);
  const keys = [scope + "name:" + (subject || name)];
  for (const url of urls) keys.push(scope + "url:" + url);
  return {
    profile,
    name,
    subject,
    topic,
    category: dominant(categories, urls.size),
    host: dominant(hosts, urls.size),
    keys,
  };
}
type Row = ReturnType<typeof describe>;

function related(a: Row, b: Row) {
  const left = a.profile,
    right = b.profile;
  if (!a.topic || a.topic !== b.topic || Math.min(left.urls.size, right.urls.size) < 2)
    return false;
  // A shared platform can host countless unrelated projects. A site must
  // identify the specific topic, or a recurring title term must corroborate it.
  const topic = a.topic.toLowerCase().replace(/[. ]/gu, "");
  if (
    a.host &&
    a.host === b.host &&
    a.host.split(".").some((part) => part === topic || part === topic + "js")
  )
    return true;
  const siteWords = new Set([...(a.host ?? "").split("."), ...(b.host ?? "").split(".")]);
  for (const [term, count] of left.terms) {
    const other = right.terms.get(term) ?? 0;
    if (
      term !== topic &&
      !siteWords.has(term) &&
      count >= 2 &&
      other >= 2 &&
      count * 2 >= left.urls.size &&
      other * 2 >= right.urls.size
    )
      return true;
  }
  return false;
}

function compare(a: Row, b: Row): Merge["reason"] | undefined {
  if (
    a.profile.folder.id === b.profile.folder.id ||
    (a.topic && b.topic && a.topic !== b.topic) ||
    (a.category && b.category && a.category !== b.category)
  )
    return;
  if (a.name === b.name && !placeholder.test(a.name)) return "names";
  if (a.name !== b.name && (identifier.test(a.name) || identifier.test(b.name))) return;
  const left = a.profile.urls,
    right = b.profile.urls;
  let shared = 0;
  for (const url of left) if (right.has(url)) shared++;
  if (shared === left.size && shared === right.size) return "pages";
  if (!a.subject || a.subject !== b.subject) return;
  if (shared >= 2 && shared * 3 >= left.size * 2 && shared * 2 >= right.size) return "pages";
  if (related(a, b)) return "overlap";
  return undefined;
}

// A common bookmark can occur in thousands of sibling folders. Never turn
// a crowded bucket into all-pairs comparisons or take an arbitrary prefix.
const limit = 24;
const priority = { names: 3, pages: 2, overlap: 1 };
export function suggestMerges(profiles: readonly CleanupProfile[]): Merge[] {
  const rows = profiles
    .filter(({ folder, urls }) => urls.size && !folder.untitled && folder.name.trim())
    .map(describe)
    .filter((row) => row.name)
    .sort(
      (a, b) =>
        b.profile.urls.size - a.profile.urls.size ||
        (a.profile.folder.id < b.profile.folder.id ? -1 : 1),
    );
  const index = new Map<string, number[] | null>();
  for (const [i, row] of rows.entries()) {
    for (const key of row.keys) {
      const bucket = index.get(key);
      if (bucket === null) continue;
      if (!bucket) index.set(key, [i]);
      else if (bucket.length < limit) bucket.push(i);
      else index.set(key, null);
    }
  }
  const result: Merge[] = [];
  const merging = new Set<number>();
  for (const [i, row] of rows.entries()) {
    // The first key indexes the label. A page match cannot resolve
    // hidden competition among siblings with an overloaded label.
    if (index.get(row.keys[0]!) === null) continue;
    const choices = new Set<number>();
    for (const key of row.keys) {
      // Equal-size peers all participate in tie detection. ID order
      // orients a lone pair, but must not pick among three equal folders.
      for (const candidate of index.get(key) ?? []) {
        if (candidate !== i && rows[candidate]!.profile.urls.size >= row.profile.urls.size)
          choices.add(candidate);
      }
      if (choices.size > limit) break;
    }
    if (choices.size > limit) continue;
    let best: Merge | undefined;
    let winner = -1;
    let tie = false;
    for (const j of choices) {
      const other = rows[j]!;
      const reason = compare(row, other);
      if (!reason) continue;
      const target = other.profile;
      const delta = best
        ? priority[reason] - priority[best.reason] || target.urls.size - best.target.urls.size
        : 1;
      if (delta === 0) tie = true;
      if (delta > 0) {
        best = { source: row.profile, target, reason };
        winner = j;
        tie = false;
      }
    }
    // Stronger rows have already been resolved. Never redirect their
    // candidates transitively into a destination we haven't compared.
    if (best && !tie && winner < i && !merging.has(winner)) {
      merging.add(i);
      result.push(best);
    }
  }
  return result;
}
