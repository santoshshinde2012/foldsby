import {
  BOOKMARK_LIMITS,
  FilingRuleSchema,
  isRuleLive,
  normalizeFolderName,
  type FilingRule,
  type FilingRuleScope,
} from "@/shared";
import { BOOKMARK_DATA_KEYS } from "./data-keys";

const RULES_KEY = BOOKMARK_DATA_KEYS.rules;
// ---- storage helpers -------------------------------------------------------

/** The outcome of one storage read. `{ ok: false }` means the read THREW; it is
 *  deliberately a different value from a successful read of a key that isn't
 *  there, because the two must lead to different decisions. */
type Read<T> = { ok: true; value: T | undefined } | { ok: false };

async function readKey<T>(key: string): Promise<Read<T>> {
  try {
    const r = await chrome.storage.local.get(key);
    return { ok: true, value: r?.[key] as T | undefined };
  } catch {
    return { ok: false };
  }
}

async function writeKey(key: string, value: unknown): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

/**
 * Thrown when a read-modify-write gave up because its read failed.
 *
 * What the user saw: one transient `chrome.storage` error — the worker being
 * torn down mid-call, a quota blip — and their entire learned folder log was
 * gone. The old `readKey(key, fallback)` returned the fallback on failure, the
 * caller merged its one increment into that empty array, and wrote it back. The
 * code looked right because "degrade, never crash the caller" is right for a
 * reader; it is data loss for a writer.
 *
 * Every mutation now refuses to write when it could not read, and says so. The
 * callers in `background/` all swallow this (a lost increment is not worth a
 * toast); it is an error rather than a silent no-op so that they *can* tell
 * "not written" from "written", and so a test can assert the refusal.
 */
export class BookmarkStoreReadError extends Error {
  constructor(key: string) {
    super(`bookmarks store: read of "${key}" failed; refusing to overwrite it`);
    this.name = "BookmarkStoreReadError";
  }
}

let writeChain: Promise<unknown> = Promise.resolve();

function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const locked = (): Promise<T> =>
    typeof navigator !== "undefined" && navigator.locks
      ? navigator.locks.request("foldsby-bookmarks-store", fn)
      : fn();
  const run = writeChain.then(locked, locked);
  writeChain = run.catch(() => undefined);
  return run;
}

async function mutateRows<T>(
  key: string,
  parse: (raw: unknown) => T[],
  identity: (row: T) => string,
  cap: (rows: T[]) => T[],
  apply: (rows: T[]) => T[] | null,
): Promise<void> {
  await serialize(async () => {
    const base = await readKey<unknown>(key);
    if (!base.ok) throw new BookmarkStoreReadError(key);
    const before = parse(base.value);
    // Snapshotted BEFORE `apply`, which is free to mutate the array in place:
    // this is the set of identities we are answerable for. Anything outside it
    // in the fresh read is another context's work, and is not ours to drop.
    const seen = new Set(before.map(identity));
    const next = apply(before);
    if (next === null) return;

    const fresh = await readKey<unknown>(key);
    if (!fresh.ok) throw new BookmarkStoreReadError(key);
    const freshRows = parse(fresh.value);
    const live = new Set(freshRows.map(identity));
    // Gone from the fresh read but present in the first one: the other context
    // deleted it while we worked. Ours is a stale copy, not a row to restore.
    const kept = next.filter((r) => {
      const id = identity(r);
      return live.has(id) || !seen.has(id);
    });
    const mine = new Set(kept.map(identity));
    const foreign = freshRows.filter((r) => {
      const id = identity(r);
      return !seen.has(id) && !mine.has(id);
    });
    await writeKey(key, cap([...kept, ...foreign]));
  });
}

// ---- Folders ---------------------------------------------------------------

/**
 * Trim a folder's DISPLAY name to what `BookmarkFolderEntrySchema` accepts.
 *
 * What the user saw: a folder they'd named something long — a full sentence, a
 * pasted title — never appeared in the learned-folder list and never gained a
 * usage count, no matter how many bookmarks they filed there. The row was
 * written happily (the writer never validated) and then dropped by every read,
 * because the schema caps `name` at MAX_FOLDER_NAME_CHARS. It also sat in
 * storage taking one of the MAX_FOLDER_INDEX slots forever.
 *
 * Capping on the WRITE side rather than reading long names leniently, because
 * "bound everything" is this store's whole justification for not being a
 * database, and a bound that only some readers enforce is not a bound. The cost
 * is that the abbreviated name no longer normalizes to the same key as the real
 * folder title, so `buildCandidates` cannot match a usage count to it — the
 * same count-of-zero such a folder has today. The fix for that is on the
 * candidate side: join on the stored `key`, not on the display name.
 *
 * Used by the filing-memory ledger too, whose `folderName` carries the same
 * cap, so a rule for a long-named folder is not written and then dropped by the
 * next read.
 *
 * Exported so a reader can ask "does this stored name stand for that folder"
 * exactly, by capping the folder the same way, instead of guessing from the
 * part before an ellipsis — a guess that also matched a short folder whose
 * real name ends in "…" (see `bookmarks/undo-move.ts`).
 */
export function capFolderName(name: string): string {
  const max = BOOKMARK_LIMITS.MAX_FOLDER_NAME_CHARS;
  if (name.length <= max) return name;
  // The ellipsis costs one unit; back off one more if cutting there would split
  // a surrogate pair (an emoji in a folder name) into a lone half.
  let cut = max - 1;
  const lead = name.charCodeAt(cut - 1);
  if (lead >= 0xd800 && lead <= 0xdbff) cut -= 1;
  return `${name.slice(0, cut)}…`;
}

/** Whether a stored rule or filing row names `folder`, comparing the capped
 *  form both sides were written in. */
export function namesFolder(stored: string, folder: string): boolean {
  return normalizeFolderName(stored) === normalizeFolderName(capFolderName(folder));
}

/** Rows that don't parse are dropped, not repaired: a ledger holding a rule we
 *  cannot read is a ledger that would apply a rule we cannot read. */
function parseRules(raw: unknown): FilingRule[] {
  const out: FilingRule[] = [];
  for (const row of Array.isArray(raw) ? raw : []) {
    const parsed = FilingRuleSchema.safeParse(row);
    if (parsed.success) out.push(parsed.data);
  }
  return withoutShadowedHostInferences(out);
}

/**
 * Drop every INFERRED host rule whose host the ledger also shows going to a
 * different folder at host + path.
 *
 * `inferredKeys` stopped new ones being written: inference used to write the
 * bare host, so two github.com repos filed into "React" made `github.com →
 * React` a rule at the inferred floor, and every later github.com page was
 * answered from memory, silently, before any classifier ran. That fix could not
 * reach the rules already in people's ledgers. They kept answering for whole
 * multi-topic sites until a correction or a Forget happened to land on them,
 * and since a memory hit is never re-learned and its toast has no Change…, the
 * one page most likely to be misfiled was the one least likely to be corrected.
 *
 * So the same evidence `inferredKeys` refuses a new host rule on — a
 * `host/segment` rule (taught or inferred, live or retired) naming another
 * folder — retires an old one here. Done on every parse rather than as a
 * one-time migration with a "done" flag: it is idempotent, it costs one pass
 * over at most MAX_FILING_RULES rows, and it keeps holding as the ledger
 * changes — a host rule inferred when its host had one topic stops answering
 * the moment the user teaches a second. A read only filters; the next write of
 * the ledger (any learn, miss or Forget) drops the rows from storage too.
 *
 * TAUGHT host rules are never touched. The user said that host goes there, and
 * nothing inferred outranks that, here or in `learnFiling`.
 */
function withoutShadowedHostInferences(rows: FilingRule[]): FilingRule[] {
  const pathFolders = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.scope !== "hostPath") continue;
    const slash = r.key.indexOf("/");
    if (slash <= 0) continue;
    const host = r.key.slice(0, slash);
    const folders = pathFolders.get(host) ?? new Set<string>();
    folders.add(normalizeFolderName(r.folderName));
    pathFolders.set(host, folders);
  }
  if (pathFolders.size === 0) return rows;
  return rows.filter((r) => {
    if (r.taught || r.scope !== "host") return true;
    const folders = pathFolders.get(r.key);
    if (!folders) return true;
    const norm = normalizeFolderName(r.folderName);
    return [...folders].every((f) => f === norm);
  });
}

/** One rule per (scope, key) — the invariant `learnFiling` maintains, and what
 *  lets a concurrent write from the other context be merged rather than lost. */
const ruleIdentity = (r: Pick<FilingRule, "scope" | "key">): string => `${r.scope}\u0000${r.key}`;

/** Keep the ledger bounded: least-recently-used rules fall off the end. Retired
 *  rules (the user contradicted them) are dropped first — they are dead weight
 *  that only exists to be shown in the options list.
 *
 *  The sort has to happen WITHIN each group, not across the concatenation.
 *  `[...live, ...dead].sort(byRecency)` reads as "live first, then by recency"
 *  and is neither: `Array.prototype.sort` reorders the whole array on the one
 *  comparator, so the concatenation order is discarded entirely and a rule the
 *  user contradicted last week outranked one they TAUGHT months ago. The
 *  comment above was describing an intention the code dropped on the next
 *  line. */
function prune(input: FilingRule[]): FilingRule[] {
  // The parse already filters these out of every read, but a write can carry
  // rows that never went through it — `replaceFilingRules` writes an imported
  // backup as given — and a rule the next read would discard is not worth
  // storing.
  const rows = withoutShadowedHostInferences(input);
  if (rows.length <= BOOKMARK_LIMITS.MAX_FILING_RULES) return rows;
  const byRecency = (a: FilingRule, b: FilingRule): number => b.lastUsed - a.lastUsed;
  const live = rows.filter(isRuleLive).sort(byRecency);
  const dead = rows.filter((r) => !isRuleLive(r)).sort(byRecency);
  return [...live, ...dead].slice(0, BOOKMARK_LIMITS.MAX_FILING_RULES);
}

async function mutateRules(fn: (rows: FilingRule[]) => FilingRule[] | null): Promise<void> {
  await mutateRows(RULES_KEY, parseRules, ruleIdentity, prune, fn);
}

/**
 * The one key an INFERRED filing may be written at: host + first path segment
 * when the page has one, the bare host only when it does not — and never a host
 * the ledger already shows going to two different folders.
 *
 * Inference used to write the host and nothing else, and that turned a
 * multi-topic site into a one-folder site. Two github.com repos filed into
 * "React" made `github.com → React` a rule with two hits, which is the
 * inferred floor, so every later github.com page — a Rust repo, a Go library
 * — was answered from memory at 0.88 before any classifier ran, as a quiet
 * "Saved to …" with no Change… button. And because a memory hit is never
 * re-learned, nothing short of the user correcting it would ever ask the model
 * about that host again. The precedence in `matchFilingMemory` (hostPath before
 * host) was designed for exactly these hosts, and inference never wrote the
 * scope it relies on.
 *
 * `github.com/facebook` and `github.com/rust-lang` are different keys, so the
 * narrower scope is what keeps one repo's folder from becoming the site's. The
 * bare host remains for pages that have no path (a homepage), and even then is
 * refused once any rule for that host — at either scope, taught or inferred,
 * live or retired — names a different folder: two folders under one host is
 * precisely the evidence that the host alone does not decide the folder.
 *
 * What this cannot see: a first path segment shared by unrelated pages
 * (`youtube.com/watch`) is one key, so two consistent inferences there still
 * make a rule. The ledger keeps no history of a key's past answers to tell
 * that apart from a genuinely single-topic path.
 */
function inferredKeys(
  keys: readonly { scope: FilingRuleScope; key: string }[],
  rows: readonly FilingRule[],
  folder: string,
): { scope: FilingRuleScope; key: string }[] {
  const hostPath = keys.find((k) => k.scope === "hostPath");
  if (hostPath) return [hostPath];
  const host = keys.find((k) => k.scope === "host");
  if (!host) return [];
  const norm = normalizeFolderName(folder);
  const under = `${host.key}/`;
  const elsewhere = rows.some(
    (r) =>
      (r.scope === "host"
        ? r.key === host.key
        : r.scope === "hostPath" && r.key.startsWith(under)) &&
      normalizeFolderName(r.folderName) !== norm,
  );
  return elsewhere ? [] : [host];
}

/**
 * Record that a page belongs in a folder.
 *
 * `taught` separates the two kinds of evidence, and the distinction matters:
 *
 *   taught  — the user SAID so, by moving the bookmark or undoing our filing.
 *             Written at every scope the page offers, because a direct
 *             correction is the strongest signal this system will ever get.
 *   inferred — we filed it there and the user did not object. Written at ONE
 *             scope, the narrowest site-level key the page has (see
 *             `inferredKeys`), because "they did not complain" is weak
 *             evidence and minting token rules from it would fill the ledger
 *             with noise.
 */
export async function learnFiling(
  keys: readonly { scope: FilingRuleScope; key: string }[],
  folderName: string,
  now: number,
  taught: boolean,
): Promise<void> {
  if (keys.length === 0 || !folderName) return;
  // `FilingRuleSchema` caps `folderName` exactly as the folder log does, and an
  // over-long name written raw here would parse as a rule on the way in and as
  // nothing at all on the way out — learned, then dropped by the next read.
  const folder = capFolderName(folderName);
  await mutateRules((rows) => learnedRules(rows, keys, folder, now, taught));
}

function learnedRules(
  rows: FilingRule[],
  keys: readonly { scope: FilingRuleScope; key: string }[],
  folder: string,
  now: number,
  taught: boolean,
): FilingRule[] | null {
  // Chosen against the rows just read, because whether an inference may
  // write a host rule depends on what the ledger already holds for the host.
  const wanted = taught ? keys : inferredKeys(keys, rows, folder);
  if (wanted.length === 0) return null;
  for (const { scope, key } of wanted) {
    const i = rows.findIndex((r) => r.scope === scope && r.key === key);
    const prev = i >= 0 ? rows[i] : undefined;
    if (prev && normalizeFolderName(prev.folderName) === normalizeFolderName(folder)) {
      // Same answer as before: corroboration.
      rows[i] = { ...prev, hits: prev.hits + 1, lastUsed: now, taught: prev.taught || taught };
    } else if (prev) {
      // A DIFFERENT answer for a key we already hold. Rewrite it rather than
      // adding a competing row: two rules for one key would make the ledger's
      // answer depend on array order, which is not something a user could
      // ever reason about.
      //
      // The misses do NOT carry over onto a TAUGHT answer, and that is the
      // whole of this branch's history. They used to, on the reasoning that a
      // key the user keeps changing their mind about should stop winning —
      // which is right about the OLD answer and fatal to the new one.
      // `recordCorrection` increments the miss and then calls this, nothing
      // ever clears a miss, and `isRuleLive` retires at RULE_RETIRE_MISSES.
      // So the fourth correction of a key arrived already dead: the user's
      // most recent explicit instruction was ignored, and every further
      // correction pushed it further out of reach. Token-scope rules, which
      // several unrelated pages can share, reached that in weeks.
      //
      // An INFERENCE still inherits them. "We filed it here and nobody
      // complained" is not evidence strong enough to clear a record of the
      // user having complained before.
      if (!taught && prev.taught) continue; // never let an inference overwrite a correction
      rows[i] = {
        scope,
        key,
        folderName: folder,
        hits: 1,
        misses: taught ? 0 : prev.misses,
        lastUsed: now,
        taught: taught || prev.taught,
      };
    } else {
      rows.push({ scope, key, folderName: folder, hits: 1, misses: 0, lastUsed: now, taught });
    }
  }
  return rows;
}

/** Recovery reads must not mistake an unavailable ledger for an empty one. */
export async function getFilingRulesForRecovery(): Promise<FilingRule[]> {
  const read = await readKey<unknown>(RULES_KEY);
  if (!read.ok) throw new BookmarkStoreReadError(RULES_KEY);
  return parseRules(read.value);
}

export interface FilingLearningChange {
  scope: FilingRuleScope;
  key: string;
  before: FilingRule | null;
  after: FilingRule | null;
}

export function sameFilingRule(
  a: FilingRule | null | undefined,
  b: FilingRule | null | undefined,
): boolean {
  if (!a || !b) return a === b;
  return (
    a.scope === b.scope &&
    a.key === b.key &&
    a.folderName === b.folderName &&
    a.hits === b.hits &&
    a.misses === b.misses &&
    a.lastUsed === b.lastUsed &&
    a.taught === b.taught
  );
}

/** The exact ledger delta can be journaled before teaching anything. */
export function planTaughtFilingLearning(
  rules: readonly FilingRule[],
  assignments: readonly {
    keys: readonly { scope: FilingRuleScope; key: string }[];
    folderName: string;
  }[],
  now: number,
): FilingLearningChange[] {
  let after = rules.map((row) => ({ ...row }));
  for (const assignment of assignments) {
    after = prune(
      learnedRules(after, assignment.keys, capFolderName(assignment.folderName), now, true) ??
        after,
    );
  }
  const beforeByKey = new Map(rules.map((row) => [ruleIdentity(row), row]));
  const afterByKey = new Map(after.map((row) => [ruleIdentity(row), row]));
  const changes: FilingLearningChange[] = [];
  for (const key of new Set([...beforeByKey.keys(), ...afterByKey.keys()])) {
    const before = beforeByKey.get(key) ?? null;
    const next = afterByKey.get(key) ?? null;
    if (sameFilingRule(before, next)) continue;
    const identity = next ?? before;
    if (identity) changes.push({ scope: identity.scope, key: identity.key, before, after: next });
  }
  return changes;
}

/** Compare the entire row, including counters: a later corroboration is an edit too. */
export async function applyFilingLearning(changes: readonly FilingLearningChange[]): Promise<void> {
  const byKey = new Map(changes.map((change) => [ruleIdentity(change), change]));
  await restoreFilingRules(
    changes.map((change) => ({ ...change, row: change.after })),
    (current, entry) => sameFilingRule(current, byKey.get(ruleIdentity(entry))?.before),
  );
}

export async function undoFilingLearning(changes: readonly FilingLearningChange[]): Promise<void> {
  const byKey = new Map(changes.map((change) => [ruleIdentity(change), change]));
  await restoreFilingRules(
    changes.map((change) => ({ ...change, row: change.before })),
    (current, entry) => sameFilingRule(current, byKey.get(ruleIdentity(entry))?.after),
  );
}

/** One ledger key to put back: the row it should hold, or null for none. */
export interface RuleRestore {
  scope: FilingRuleScope;
  key: string;
  row: FilingRule | null;
}

/**
 * Put specific ledger keys back to given rows, touching no other key.
 *
 * Built for the manager's Undo (`bookmarks/undo-move.ts`), which used to read
 * the whole ledger, edit its copy and hand the copy to `replaceFilingRules`.
 * Anything written between that read and the write — the worker filing
 * another page a moment earlier, a rule it inferred, a Forget in the options
 * tab — was overwritten by the stale copy, because a whole-ledger replace is
 * by definition an answer for every key.
 *
 * Here the write is scoped to the keys named, and `when` is asked about each
 * one against the row as it stands INSIDE the serialized write, so the
 * decision and the write read the same ledger. Every other row is carried
 * over exactly as `mutateRows` finds it, including rows the other context adds
 * mid-write. Resolves to the entries that were applied, so a caller can do the
 * bookkeeping that depends on which ones were (folder counts, say).
 */
export async function restoreFilingRules(
  entries: readonly RuleRestore[],
  when: (current: FilingRule | null, entry: RuleRestore) => boolean = () => true,
): Promise<RuleRestore[]> {
  const applied: RuleRestore[] = [];
  if (entries.length === 0) return applied;
  await mutateRules((rows) => {
    let next = rows;
    for (const entry of entries) {
      const i = next.findIndex((r) => r.scope === entry.scope && r.key === entry.key);
      const current = i >= 0 ? (next[i] ?? null) : null;
      if (!when(current, entry)) continue;
      applied.push(entry);
      if (entry.row) {
        next = i >= 0 ? next.map((r, j) => (j === i ? entry.row! : r)) : [...next, entry.row];
      } else if (i >= 0) {
        next = next.filter((_, j) => j !== i);
      }
    }
    return applied.length > 0 ? next : null;
  });
  return applied;
}
