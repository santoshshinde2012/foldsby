import { z } from "zod";
import { filingRationale } from "./bookmark-rationale";
import { BOOKMARK_LIMITS } from "./bookmark-settings";

const BOOKMARK_DECISION_ACTIONS = ["use_existing", "create_new"] as const;

export const BookmarkDecisionSchema = z
  .object({
    action: z.enum(BOOKMARK_DECISION_ACTIONS),
    folderName: z.string().min(1).max(BOOKMARK_LIMITS.MAX_FOLDER_NAME_CHARS),
    confidence: z.number().min(0).max(1),
    rationale: z.string().max(BOOKMARK_LIMITS.MAX_RATIONALE_CHARS).default(""),
  })
  .strict();

export type BookmarkDecision = z.infer<typeof BookmarkDecisionSchema>;

// ---------------------------------------------------------------------------
// Tokenization + name normalization — the shared spine of matching and
// consolidation. Kept deliberately simple and deterministic so it's testable.
// ---------------------------------------------------------------------------

// Tokens that carry no topical signal — dropped before matching so "the blog"
// and "blog" share a token set.
//
// "php" is NOT in this list, and its absence is deliberate. It was here with
// "html" and "index" as a URL-shaped word, but unlike those it is also the name
// of a language with a TOPIC_LEXICON entry and a folder people really call
// "PHP". Being a stop word meant tokenize("php") was [], so the lexicon entry
// was born with an empty key, php.net scored zero for its own topic, and every
// PHP page in the library landed in Read Later — permanently, since correcting
// it taught a ledger that also cannot hold the token. It is the worked example
// in the filing-memory comment at the bottom of this file.
//
// The URL noise it used to suppress is handled where it belongs instead: the
// path's file extension is stripped in deriveBookmarkContext, so /index.php and
// /viewtopic.php no longer read as pages about PHP.
const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "of",
  "for",
  "to",
  "in",
  "on",
  "my",
  "our",
  "www",
  "com",
  "org",
  "net",
  "io",
  "co",
  "app",
  "html",
  "page",
  "index",
]);

/** A word: letters, combining marks and digits, in any script. The marks
 *  matter — a Devanagari vowel sign is a mark, not a letter, and without it
 *  "काम" splits into "क" and "म". */
const WORD_RUN = /[\p{L}\p{M}\p{N}]+/gu;

/** Scripts written without spaces between words. A run of them is a whole
 *  phrase ("京都旅行ガイド"), so it goes through a dictionary segmenter before
 *  it can be compared word by word. Korean is spaced and needs none. */
const UNSPACED_RUN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** Whether a word run holds Chinese or Japanese text, which has no spaces to
 *  split on. Exported with {@link segmentUnspaced} so bookmark search splits
 *  such runs the same way the classifier does. */
export const hasUnspacedScript = (run: string): boolean => UNSPACED_RUN.test(run);

/** Where trailing-s plural folding means anything: Latin-script words. It has
 *  always been applied to every ASCII token, so keeping it to Latin keeps every
 *  ASCII result unchanged, and leaves "Работа" alone. */
const FOLDABLE_WORD = /^[\p{Script=Latin}\p{N}]+$/u;

/** Built once: constructing a Segmenter loads ICU dictionaries. `null` when
 *  the runtime has none, which leaves an unspaced run as one token — the old
 *  identity behaviour, never worse than it. */
let wordSegmenter: Intl.Segmenter | null | undefined;

/** The words inside one unspaced run, by Intl.Segmenter's dictionary. Every
 *  piece is kept, Latin included ("react入門" → "react", "入門"); a runtime
 *  without a segmenter gets the run back whole. */
export function segmentUnspaced(run: string): string[] {
  if (wordSegmenter === undefined) {
    try {
      wordSegmenter =
        typeof Intl.Segmenter === "function"
          ? new Intl.Segmenter(undefined, { granularity: "word" })
          : null;
    } catch {
      wordSegmenter = null;
    }
  }
  if (!wordSegmenter) return [run];
  const out: string[] = [];
  for (const part of wordSegmenter.segment(run)) {
    if (part.isWordLike !== false) out.push(part.segment);
  }
  return out;
}

/** Lowercase, split into words, drop stop words + 1-char tokens, and fold
 *  trivial plurals ("tools" → "tool") so related names cluster.
 *
 *  Unicode-aware. It split on `[^a-z0-9]+`, so a Japanese, Russian, Hindi or
 *  Arabic title produced no tokens at all and an accented word fell apart
 *  ("café" → "caf"). The always-available heuristic classifier is built on
 *  this, and skips any folder whose name tokenizes to nothing — so a user's own
 *  "Работа" or "旅行" folder could never be matched, and a page in their
 *  language was filed by host alone.
 *
 *  For ASCII input the result is byte-for-byte what it was, and that is a
 *  constraint rather than a nicety: token rules in the filing memory are keyed
 *  on these strings and persist across versions. Each word run is NFKC-folded
 *  on its own, AFTER splitting, so a full-width "ＰＨＰ" still reads as "php"
 *  while "Product™" cannot turn into "producttm". */
export function tokenize(input: string): string[] {
  const out: string[] = [];
  for (const raw of input.toLowerCase().match(WORD_RUN) ?? []) {
    for (const run of raw.normalize("NFKC").match(WORD_RUN) ?? []) {
      for (const word of hasUnspacedScript(run) ? segmentUnspaced(run) : [run]) {
        if (word.length <= 1 || STOP_WORDS.has(word)) continue;
        out.push(
          FOLDABLE_WORD.test(word) && word.length > 4 && word.endsWith("s") && !word.endsWith("ss")
            ? word.slice(0, -1)
            : word,
        );
      }
    }
  }
  return out;
}

export function normalizeFolderName(name: string): string {
  const tokens = tokenize(name);
  if (tokens.length > 0) return tokens.sort().join(" ");
  return name.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Whether two tokens mean the same thing for matching: equal, or one is a
 *  prefix of the other (≥3 chars) so abbreviations cluster — "dev"/"developer",
 *  "repo"/"repository", "doc"/"documentation". (A prefix, strictly: "docs" and
 *  "documentation" diverge at the fourth character and have never matched.)
 *
 *  With one exception, and it is a lexicon exception rather than a string one.
 *  "java"/"javascript" is character-for-character the same shape as
 *  "dev"/"developer": a short token that is a prefix of a longer one. No string
 *  metric can separate those two cases, which is why tightening the length
 *  floor or adding an edit-distance test never worked — every threshold that
 *  splits Java from JavaScript also splits dev from developer.
 *
 *  What CAN separate them is knowing that Java and JavaScript are two things,
 *  and {@link TOPIC_LEXICON} already knows that; it names both. So when both
 *  tokens resolve to a KNOWN topic and the topics differ, the shared prefix is
 *  a coincidence and the folders stay apart. Tokens the lexicon has never heard
 *  of — which is nearly all of them, "dev", "repo" and "docs" included — fall
 *  through to the metric untouched. Java/JavaScript is currently the only
 *  cross-topic prefix collision in the lexicon, so this rule separates exactly
 *  the pair it is meant to and leaves same-topic pairs like "docker"/
 *  "dockerfile" and "git"/"github" clustering as before.
 *
 *  ── The rule also has to fire when only ONE side is known
 *
 *  Requiring BOTH tokens to name a topic left the damaging half of the same
 *  collision wide open, because the token that does the damage is usually a
 *  word the lexicon has no reason to list:
 *
 *    tokenize("DevOps")  -> ["devop"], and every page on a `.dev` domain
 *    contributes the token "dev". "devop".startsWith("dev"), so a Svelte page
 *    on svelte.dev matched a "DevOps" folder at coverage 1.0 and filed there at
 *    confidence 0.9 — silently, since 0.9 is the tier that does not ask. That is
 *    react.dev, vite.dev, bun.dev, web.dev: a large and growing class of
 *    developer documentation, all of it landing in DevOps.
 *
 *    "Databases" -> ["database"], and a pandas page derives the topic "Data
 *    Science" -> ["data","science"]. "database".startsWith("data"), so
 *    `findSimilarFolder` folded "Data Science" onto the "Databases" folder and
 *    a Python library was filed, confidently, as a database.
 *
 *  In both, the KNOWN token is the longer one and the unknown token is a
 *  fragment of it that means something else. That direction is the whole rule.
 *  The reverse — a known token that is a PREFIX of an unknown longer one — is
 *  exactly the abbreviation case this metric exists to serve ("cloud" naming a
 *  node, "cloudflare" not; "db" naming a node, "dbeaver" not), and those must
 *  keep clustering. So the clause is deliberately asymmetric, and it can only
 *  ever REMOVE a match, never add one. */
function tokenMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  if (min < 3 || !(a.startsWith(b) || b.startsWith(a))) return false;
  const topicA = topicForToken(a);
  const topicB = topicForToken(b);
  if (topicA !== undefined && topicB !== undefined) return topicA === topicB;
  // Exactly one side names a subject. Refuse only when that side is the LONGER
  // token — i.e. the unknown one is a fragment of a name, not an abbreviation
  // of it. See the paragraphs above for why the direction matters.
  if (topicA !== undefined && a.length > b.length) return false;
  if (topicB !== undefined && b.length > a.length) return false;
  return true;
}

/** Count tokens in `a` that have a match in `b` (prefix-aware). When explaining
 *  a match, collect the word from `b` that contributed each point. */
function softOverlap(a: Set<string>, b: Set<string>, evidence?: Set<string>): number {
  let n = 0;
  for (const t of a) {
    for (const u of b) {
      if (tokenMatch(t, u)) {
        evidence?.add(u);
        n += 1;
        break;
      }
    }
  }
  return n;
}

// ---------------------------------------------------------------------------
// Consolidation — keep folders from sprawling into near-duplicates.
// ---------------------------------------------------------------------------

export interface FolderCandidate {
  /** The folder's display name, exactly as it should appear in the tree. */
  name: string;
  /** How many times Smart Bookmarks has filed here (0 for untouched folders).
   *  Used only as a gentle tie-breaker. */
  count?: number;
}

// ---------------------------------------------------------------------------
// Bookmark context — the small signal we classify on (title + URL only).
// ---------------------------------------------------------------------------

export interface BookmarkContext {
  title: string;
  url: string;
  /** Hostname with a leading "www." stripped, lowercased. Empty if unparseable. */
  host: string;
  /** Topical tokens drawn from the title, host, URL path, and (when available)
   *  the page's own content signals. */
  tokens: string[];
  /** The tokens from the BOOKMARK ITSELF — title, host, path — before
   *  `withPageSignals` merges the page's description, headings and keywords in.
   *
   *  Folder matching has to be able to tell the two apart. Page signals are
   *  large (40–60 tokens) and noisy, and a folder whose name is matched only by
   *  a stray word in an h2 is not a match for the page; the bookmark's own
   *  title and host are what it is actually about.
   *
   *  Optional so a context built by hand — or an older one read back from
   *  storage — still works; every reader falls back to `tokens`. */
  coreTokens?: string[];
  /** A short, untrusted page description (meta/og description), present only
   *  when on-device page-content extraction ran. Used as a topic hint and, for
   *  the AI path, shown to the model as DATA (never instructions). */
  description?: string;
  /** A few page headings (h1/h2/og:title), strongest topical signal when present. */
  headings?: string[];
  /** The site's self-declared name (og:site_name / application-name). */
  siteName?: string;
}

/** Drop a trailing file extension from a URL path.
 *
 *  A path's extension names the technology that served the page, never what the
 *  page is about: `/index.php`, `/viewtopic.php`, `/Default.aspx`, `/spec.json`.
 *  While "php" was a stop word the PHP case was suppressed by accident; now that
 *  it is a real topic token, every phpBB thread and WordPress login page in the
 *  library would otherwise cover the folder named "PHP" at 1.0 and file itself
 *  there. Stripping the extension is the honest version of what the stop word
 *  was doing, and it fixes `.aspx` and `.jsp` at the same time.
 *
 *  Letters only, so a version segment like `/api/v1.2` keeps its ".2". */
function stripPathExtension(pathname: string): string {
  return pathname.replace(/\.[a-z]{1,5}$/i, "");
}

/** Build the classification context from just a bookmark's title + URL. Never
 *  throws — a malformed URL degrades to title-only tokens. */
export function deriveBookmarkContext(title: string, url: string): BookmarkContext {
  let host = "";
  let pathTokens: string[] = [];
  try {
    const u = new URL(url);
    host = u.hostname.replace(/^www\./, "").toLowerCase();
    pathTokens = tokenize(stripPathExtension(decodeURIComponent(u.pathname)));
  } catch {
    /* not a parseable URL (e.g. a javascript: or file: bookmark) — title only */
  }
  // Host label tokens (drop the TLD) carry strong topical signal: "react.dev"
  // → "react", "news.ycombinator.com" → "news", "ycombinator".
  const hostTokens = host ? tokenize(host) : [];
  const tokens = [...new Set([...tokenize(title), ...hostTokens, ...pathTokens])];
  // coreTokens is a snapshot of `tokens` taken HERE, before any page signals
  // exist. `withPageSignals` spreads the context and overwrites only `tokens`,
  // so this survives untouched and stays the bookmark's own identity.
  return { title, url, host, tokens, coreTokens: tokens };
}

// ---------------------------------------------------------------------------
// Folder-naming standards — the heart of "clean and organized". Every folder
// name (whether the AI proposes it or the heuristic does) is run through
// standardizeFolderName so the tree stays consistent: Title Case, ≤4 words,
// known acronyms upper-cased, no emoji/punctuation/quotes, brand casing kept.
// And when nothing existing fits, we prefer a name from STANDARD_CATEGORIES — a
// small, evergreen taxonomy — instead of a site-derived junk word.
// ---------------------------------------------------------------------------

/** Acronyms that should stay fully upper-cased in a folder name. */
const ACRONYMS = new Set([
  "ai",
  "ml",
  "ui",
  "ux",
  "api",
  "sdk",
  "css",
  "html",
  "js",
  "ts",
  "seo",
  "cli",
  "db",
  "ide",
  "qa",
  "cpu",
  "gpu",
  "ios",
  "aws",
  "gcp",
  "sql",
  "faq",
  "rss",
  "pdf",
  "url",
  "saas",
  "b2b",
  "b2c",
  "crm",
  "hr",
  "pr",
  "kpi",
  "ocr",
  "llm",
  "nlp",
]);

/** Connector words kept lowercase when they aren't the first word. */
const LOWER_WORDS = new Set(["of", "and", "the", "for", "to", "in", "on", "a", "an", "with", "by"]);

/** The default folder for a link with no clear topic — clean and obvious,
 *  never a domain-derived word like "Blog" or "Www". */
export const DEFAULT_FOLDER_NAME = "Read Later";

/**
 * Normalize any proposed folder name to the house standard: strip emoji /
 * quotes / stray punctuation, collapse whitespace, cap to ≤4 words, Title Case
 * each word (upper-casing known acronyms, keeping intentional brand casing like
 * "GitHub"/"iOS", lowercasing connector words). Falls back to DEFAULT_FOLDER_NAME
 * when nothing usable remains.
 */
export function standardizeFolderName(raw: string): string {
  const cleaned = raw
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}& ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = cleaned.split(" ").filter(Boolean).slice(0, 4);
  if (words.length === 0) return DEFAULT_FOLDER_NAME;

  const styled = words.map((w, i) => {
    if (w === "&") return "&";
    const alnum = w.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (ACRONYMS.has(alnum)) return alnum.toUpperCase();
    if (i > 0 && LOWER_WORDS.has(w.toLowerCase())) return w.toLowerCase();
    // Keep intentional interior capitals (GitHub, iOS, DevOps, JavaScript).
    if (/[A-Z]/.test(w.slice(1))) return w;
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  });
  const out = styled.join(" ").trim().slice(0, BOOKMARK_LIMITS.MAX_FOLDER_NAME_CHARS).trim();
  return out || DEFAULT_FOLDER_NAME;
}

/** A standard, evergreen folder category and the (base-form) tokens that signal
 *  it. Tokens are matched exactly against the bookmark's tokens (which already
 *  include the site's brand, e.g. "github" / "youtube"). */
interface StandardCategory {
  name: string;
  keywords: readonly string[];
}

export const STANDARD_CATEGORIES: readonly StandardCategory[] = [
  {
    name: "Development",
    keywords: [
      "dev",
      "develop",
      "developer",
      "code",
      "coding",
      "program",
      "programming",
      "api",
      "sdk",
      "framework",
      "library",
      "git",
      "github",
      "gitlab",
      "bitbucket",
      "stackoverflow",
      "npm",
      "pypi",
      "docker",
      "kubernetes",
      "devops",
      "backend",
      "frontend",
      "compiler",
      "terminal",
      "linux",
      "regex",
      "mdn",
      "sql",
      "database",
      "postgres",
      "mysql",
      "redis",
    ],
  },
  {
    name: "AI & ML",
    keywords: [
      "ai",
      "ml",
      "llm",
      "gpt",
      "openai",
      "anthropic",
      "claude",
      "gemini",
      "huggingface",
      "neural",
      "dataset",
      "embedding",
      "prompt",
      "langchain",
      "diffusion",
    ],
  },
  {
    name: "Design",
    keywords: [
      "design",
      "ui",
      "ux",
      "figma",
      "dribbble",
      "behance",
      "sketch",
      "font",
      "typography",
      "color",
      "palette",
      "icon",
      "illustration",
      "canva",
    ],
  },
  {
    name: "News",
    keywords: [
      "news",
      "article",
      "headline",
      "press",
      "reuters",
      "bbc",
      "nytimes",
      "verge",
      "techcrunch",
      "guardian",
      "bloomberg",
    ],
  },
  {
    name: "Reference",
    keywords: [
      "doc",
      "docs",
      "documentation",
      "reference",
      "wiki",
      "wikipedia",
      "manual",
      "guide",
      "handbook",
      "spec",
      "cheatsheet",
    ],
  },
  {
    name: "Reading",
    keywords: [
      "read",
      "reading",
      "blog",
      "essay",
      "medium",
      "substack",
      "longread",
      "story",
      "newsletter",
    ],
  },
  {
    name: "Productivity",
    keywords: [
      "productivity",
      "notion",
      "todoist",
      "trello",
      "asana",
      "calendar",
      "task",
      "todo",
      "note",
      "workflow",
      "obsidian",
    ],
  },
  {
    name: "Finance",
    keywords: [
      "finance",
      "financial",
      "stock",
      "invest",
      "investing",
      "crypto",
      "bitcoin",
      "ethereum",
      "bank",
      "banking",
      "money",
      "budget",
      "tax",
      "accounting",
    ],
  },
  {
    name: "Shopping",
    keywords: [
      "shop",
      "shopping",
      "store",
      "buy",
      "price",
      "deal",
      "product",
      "amazon",
      "ebay",
      "etsy",
      "aliexpress",
      "cart",
    ],
  },
  {
    name: "Social",
    keywords: [
      "social",
      "twitter",
      "facebook",
      "instagram",
      "reddit",
      "linkedin",
      "mastodon",
      "threads",
      "tiktok",
    ],
  },
  {
    name: "Entertainment",
    keywords: [
      "movie",
      "film",
      "music",
      "video",
      "game",
      "gaming",
      "stream",
      "youtube",
      "netflix",
      "spotify",
      "twitch",
      "podcast",
    ],
  },
  {
    name: "Education",
    keywords: [
      "course",
      "learn",
      "learning",
      "tutorial",
      "education",
      "university",
      "lecture",
      "coursera",
      "udemy",
      "edx",
      "khan",
    ],
  },
  {
    name: "Travel",
    keywords: [
      "travel",
      "flight",
      "hotel",
      "trip",
      "vacation",
      "itinerary",
      "booking",
      "airbnb",
      "expedia",
      "tripadvisor",
    ],
  },
  {
    name: "Health",
    keywords: [
      "health",
      "fitness",
      "medical",
      "doctor",
      "diet",
      "nutrition",
      "workout",
      "exercise",
      "wellness",
    ],
  },
  {
    name: "Career",
    keywords: [
      "job",
      "jobs",
      "career",
      "resume",
      "hiring",
      "recruit",
      "interview",
      "salary",
      "indeed",
      "glassdoor",
    ],
  },
];

// Match against the SAME base form tokenize() produces, exactly as
// TOPIC_LEXICON_NORM does further down.
//
// The table above is hand-written English, and the matcher compares it against
// ctx.tokens, which tokenize() has already singularized. Seven keywords were
// therefore unreachable — "kubernetes", "devops", "postgres", "redis",
// "reuters", "nytimes", "threads" all arrive as "kubernete", "devop", "postgre",
// "redi", "reuter", "nytime", "thread" and matched nothing. A Kubernetes page
// scored zero for Development.
//
// Normalizing the table here rather than rewriting those seven strings is the
// point: the next keyword someone adds is normalized too, instead of being dead
// on arrival with nothing to say so. `flatMap` also means a multi-word keyword
// ("machine learning") contributes both of its tokens rather than never
// matching at all.
const STANDARD_CATEGORIES_NORM: readonly { name: string; keys: ReadonlySet<string> }[] =
  STANDARD_CATEGORIES.map((c) => ({
    name: c.name,
    keys: new Set(c.keywords.flatMap((k) => tokenize(k))),
  }));

/** Map a bookmark to a standard category name by exact token hits, or null when
 *  no category clearly applies. */
export function matchStandardCategory(ctx: BookmarkContext): string | null {
  const toks = new Set(ctx.tokens);
  let best: string | null = null;
  let bestScore = 0;
  for (const cat of STANDARD_CATEGORIES_NORM) {
    let score = 0;
    for (const kw of cat.keys) if (toks.has(kw)) score += 1;
    if (score > bestScore) {
      best = cat.name;
      bestScore = score;
    }
  }
  return bestScore > 0 ? best : null;
}

// ---------------------------------------------------------------------------
// Topic derivation — name a folder after the page's actual subject (the
// technology / product / topic), not a broad bucket or a raw domain. This is
// what makes folders specific yet reusable: a React page → "React", a
// Kubernetes article → "Kubernetes". A curated lexicon keeps naming consistent
// (so "ReactJS" / "react.js" / "React" all land on one "React" folder), and a
// conservative title fallback covers the long tail. Page-content signals (when
// available) sharpen the match without ever being treated as instructions.
// ---------------------------------------------------------------------------

/** A specific, reusable topic and the (base-form) tokens that signal it. */
interface TopicLexEntry {
  topic: string;
  keywords: readonly string[];
  /**
   * Broader nodes this topic BELONGS TO, nearest first.
   *
   * Names another lexicon topic, or one of the {@link TOPIC_GROUPS} below. It
   * licenses two things and nothing else:
   *
   *   · REUSE — a Kubernetes page may be filed into a folder the user already
   *     has for DevOps. Only upward: a general DevOps page is never filed into
   *     a "Kubernetes" folder.
   *   · CREATION — when nothing on the chain exists yet, the folder created is
   *     the nearest parent rather than the topic, so Kubernetes, Docker and
   *     Terraform converge on one "DevOps" folder instead of three singletons.
   *
   * Order is priority: when the user owns folders for two ancestors, the
   * earlier one wins. `Data Science` is `["Python", "Machine Learning"]`
   * because its keywords are pandas/numpy/jupyter — Python tools — so a
   * developer with both folders gets pandas in Python.
   *
   * ABSENT ON PURPOSE for the topics that ARE folder-level concepts: React,
   * Python, Rust, Go, Java, Linux, Git, CSS, Figma. That is a factual question
   * ("is this a member of something broader?") rather than a policy one, which
   * is why there is no separate "may this be a folder" flag to keep in sync —
   * a topic with no parent is one, and a topic with a parent defers to it.
   */
  parents?: readonly string[];
}

/**
 * Broad nodes that are not themselves topics, with the words people really
 * name a folder after.
 *
 * The lexicon knows Kubernetes, PostgreSQL and PyTorch. It had never heard of
 * DevOps, Databases or Front End — the folders those things actually live in —
 * so nothing could connect the two, and a Kubernetes page could only ever
 * propose a "Kubernetes" folder. That is the whole reason a real library
 * fragmented: 12 new folders from 22 saves, measured.
 *
 * `aliases` is what makes somebody else's naming work. A folder is not called
 * "DevOps"; it is called "Infra", or "Ops", or "platform stuff". Every alias
 * here is a name a person would plausibly give the folder, NOT evidence that a
 * page is about the subject — those two jobs are different and the second one
 * already belongs to `keywords` above.
 */
interface TopicGroup {
  name: string;
  aliases: readonly string[];
}

export const TOPIC_GROUPS: readonly TopicGroup[] = [
  {
    name: "DevOps",
    // "dev" is deliberately NOT here. It is the `.dev` TLD on half the
    // documentation on the web, and it is what made every svelte.dev page file
    // into DevOps at confidence 0.9 — see the note on `tokenMatch`.
    aliases: ["devops", "infra", "infrastructure", "ops", "sre", "platform", "deployment"],
  },
  { name: "Databases", aliases: ["database", "databases", "db", "datastore"] },
  { name: "Front End", aliases: ["frontend", "front end", "ui"] },
  { name: "Back End", aliases: ["backend", "back end", "server side"] },
  { name: "Mobile", aliases: ["mobile", "mobile dev"] },
  { name: "Design", aliases: ["design", "ux", "ui design", "visual"] },
  { name: "Finance", aliases: ["finance", "personal finance", "money", "investments"] },
];

/** Curated specific topics, most-specific-first (ties resolve to the earlier,
 *  more precise entry). Deliberately narrower than STANDARD_CATEGORIES: these
 *  name the *subject*, where the broad categories are the fallback bucket. */
export const TOPIC_LEXICON: readonly TopicLexEntry[] = [
  { topic: "React", keywords: ["react", "reactjs", "jsx", "redux"], parents: ["Front End"] },
  { topic: "Next.js", keywords: ["nextjs", "next"], parents: ["React", "Front End"] },
  { topic: "Vue", keywords: ["vue", "vuejs", "nuxt"], parents: ["Front End"] },
  { topic: "Angular", keywords: ["angular", "angularjs", "angular2"], parents: ["Front End"] },
  { topic: "Svelte", keywords: ["svelte", "sveltekit"], parents: ["Front End"] },
  { topic: "Ionic", keywords: ["ionic"], parents: ["Mobile"] },
  { topic: "TypeScript", keywords: ["typescript", "tsx"] },
  { topic: "JavaScript", keywords: ["javascript", "ecmascript", "es6"] },
  { topic: "Node.js", keywords: ["nodejs", "node", "express", "nestjs"], parents: ["Back End"] },
  { topic: "Python", keywords: ["python", "pypi", "pip"] },
  { topic: "Django", keywords: ["django"], parents: ["Python"] },
  { topic: "FastAPI", keywords: ["fastapi"], parents: ["Python"] },
  { topic: "Flask", keywords: ["flask"], parents: ["Python"] },
  { topic: "Rust", keywords: ["rust", "rustlang", "cargo"] },
  { topic: "Go", keywords: ["golang", "goland"] },
  { topic: "Java", keywords: ["java", "spring", "jvm"] },
  { topic: "Kotlin", keywords: ["kotlin"], parents: ["Mobile"] },
  { topic: "Swift", keywords: ["swift", "swiftui"], parents: ["Mobile"] },
  { topic: "Ruby on Rails", keywords: ["rails", "ruby"] },
  { topic: "PHP", keywords: ["php", "laravel", "symfony"] },
  { topic: ".NET", keywords: ["dotnet", "csharp"] },
  { topic: "Tailwind CSS", keywords: ["tailwind", "tailwindcss"], parents: ["CSS", "Front End"] },
  { topic: "CSS", keywords: ["css", "flexbox", "scss", "sass"] },
  { topic: "GraphQL", keywords: ["graphql", "apollo"] },
  { topic: "Docker", keywords: ["docker", "dockerfile", "compose"], parents: ["DevOps"] },
  { topic: "Kubernetes", keywords: ["kubernetes", "k8s", "kubectl", "helm"], parents: ["DevOps"] },
  { topic: "Terraform", keywords: ["terraform", "hashicorp"], parents: ["DevOps"] },
  { topic: "AWS", keywords: ["aws", "ec2", "lambda", "dynamodb"], parents: ["DevOps"] },
  { topic: "Google Cloud", keywords: ["gcp", "bigquery"], parents: ["DevOps"] },
  { topic: "Azure", keywords: ["azure"], parents: ["DevOps"] },
  { topic: "Linux", keywords: ["linux", "ubuntu", "debian", "bash"] },
  { topic: "PostgreSQL", keywords: ["postgres", "postgresql"], parents: ["Databases"] },
  { topic: "MySQL", keywords: ["mysql", "mariadb"], parents: ["Databases"] },
  { topic: "SQLite", keywords: ["sqlite", "sqlite3"], parents: ["Databases"] },
  { topic: "MongoDB", keywords: ["mongodb", "mongo"], parents: ["Databases"] },
  { topic: "Redis", keywords: ["redis"], parents: ["Databases"] },
  { topic: "Kafka", keywords: ["kafka"], parents: ["Databases"] },
  { topic: "Machine Learning", keywords: ["ml", "scikit", "xgboost", "regression"] },
  {
    topic: "LLMs",
    keywords: ["llm", "gpt", "openai", "anthropic", "claude", "gemini", "prompt"],
    parents: ["Machine Learning"],
  },
  { topic: "PyTorch", keywords: ["pytorch", "torch"], parents: ["Machine Learning"] },
  { topic: "TensorFlow", keywords: ["tensorflow", "keras"], parents: ["Machine Learning"] },
  { topic: "Hugging Face", keywords: ["huggingface"], parents: ["Machine Learning"] },
  {
    topic: "Data Science",
    keywords: ["pandas", "numpy", "jupyter", "dataset"],
    parents: ["Python", "Machine Learning"],
  },
  { topic: "Figma", keywords: ["figma"], parents: ["Design"] },
  { topic: "Notion", keywords: ["notion"] },
  { topic: "Obsidian", keywords: ["obsidian"] },
  { topic: "Git", keywords: ["git", "github", "gitlab"] },
  { topic: "Bitcoin", keywords: ["bitcoin", "btc"], parents: ["Finance"] },
  { topic: "Ethereum", keywords: ["ethereum", "solidity", "web3"], parents: ["Finance"] },
  {
    topic: "Investing",
    keywords: ["investing", "stocks", "etf", "portfolio", "dividend"],
    parents: ["Finance"],
  },
  {
    topic: "Personal Finance",
    keywords: ["budget", "savings", "mortgage", "retirement"],
    parents: ["Finance"],
  },
  { topic: "Taxes", keywords: ["tax", "taxes", "irs"] },
  { topic: "SEO", keywords: ["seo", "backlink", "serp"] },
  { topic: "Marketing", keywords: ["marketing", "advertising", "campaign", "copywriting"] },
];

// Match against the SAME base form tokenize() produces (it lowercases, strips
// punctuation, and singularizes — so "kubernetes" → "kubernete"). Normalizing
// the human-readable keywords once here keeps the lexicon above readable while
// guaranteeing its keys line up with tokenized page/title tokens.
const TOPIC_LEXICON_NORM: readonly { topic: string; keys: ReadonlySet<string> }[] =
  TOPIC_LEXICON.map((e) => ({
    topic: e.topic,
    keys: new Set(e.keywords.flatMap((k) => tokenize(k))),
  }));

/**
 * What broader nodes a topic belongs to, nearest first. Empty for a topic that
 * IS a folder-level concept (React, Python, Linux) rather than a member of one.
 */
const PARENTS_BY_TOPIC: ReadonlyMap<string, readonly string[]> = new Map(
  TOPIC_LEXICON.filter((e) => e.parents?.length).map((e) => [e.topic, e.parents!]),
);

/** A topic and everything it belongs to, nearest first, cycles refused. */
export function nodeChain(topic: string): string[] {
  const chain: string[] = [topic];
  const seen = new Set([topic]);
  for (let depth = 0; depth < 3; depth += 1) {
    const next = PARENTS_BY_TOPIC.get(chain[chain.length - 1]!)?.[0];
    if (!next || seen.has(next)) break;
    chain.push(next);
    seen.add(next);
  }
  // Siblings of the nearest parent matter too — `Data Science` names both
  // Python and Machine Learning, and the user may have a folder for either.
  for (const extra of PARENTS_BY_TOPIC.get(topic)?.slice(1) ?? []) {
    if (!seen.has(extra)) {
      chain.push(extra);
      seen.add(extra);
    }
  }
  return chain;
}

/**
 * Which node, if any, a folder of the user's stands for.
 *
 * This is the half that makes somebody else's naming work, and it is the half
 * the feature never had. A folder is not called "DevOps"; it is called "Infra",
 * or "Ops", or "ML". Measured against exactly those three names, the classifier
 * scored 0/7 and invented a folder every time — not because it misread the
 * pages, but because nothing could see that "Infra" and a Kubernetes page were
 * about the same thing.
 *
 * Two rungs, cheapest first:
 *   · the whole name, normalized, against every node name and multi-word alias
 *     ("DevOps", "Front End", "Machine Learning", "Data Bases");
 *   · else each token against single-word names and aliases, so "k8s stuff"
 *     reaches Kubernetes and "ML notes" reaches Machine Learning. Noise words
 *     need no list: "stuff" and "notes" name nothing and simply miss.
 *
 * Multi-word node names are deliberately NOT split into the token rung — a
 * folder called "Learning" must not come to mean Machine Learning.
 */
export function anchorFolder(name: string): string | null {
  const whole = NODE_BY_NORM.get(normalizeFolderName(name));
  if (whole) return whole;
  for (const token of tokenize(name)) {
    const node = NODE_BY_TOKEN.get(token) ?? TOPIC_BY_TOKEN.get(token);
    if (node) return node;
  }
  return null;
}

/** Whole normalized names and multi-word aliases → node. */
const NODE_BY_NORM: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const group of TOPIC_GROUPS) {
    for (const alias of [group.name, ...group.aliases]) {
      const key = normalizeFolderName(alias);
      if (key && !map.has(key)) map.set(key, group.name);
    }
  }
  for (const entry of TOPIC_LEXICON) {
    const key = normalizeFolderName(entry.topic);
    if (key && !map.has(key)) map.set(key, entry.topic);
  }
  return map;
})();

/** Reverse index of the lexicon: base-form token → the topic it names. First
 *  writer wins, so a token claimed by two entries resolves to the earlier,
 *  more precise one — the same tie-break {@link deriveTopicFolder} uses. */
const TOPIC_BY_TOKEN: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  for (const entry of TOPIC_LEXICON_NORM) {
    for (const key of entry.keys) if (!m.has(key)) m.set(key, entry.topic);
  }
  return m;
})();

/** The topic a base-form token names, or undefined when the lexicon has never
 *  heard of it (the common case — the lexicon is ~50 entries and the long tail
 *  is everything else). Used by {@link tokenMatch} to refuse a prefix match
 *  between two tokens that are known to be different subjects. */
function topicForToken(token: string): string | undefined {
  return NODE_BY_TOKEN.get(token) ?? TOPIC_BY_TOKEN.get(token);
}

/**
 * Single-word names of the BROAD nodes, so `tokenMatch` can recognise them too.
 *
 * `TOPIC_BY_TOKEN` only ever held the lexicon's specific topics, and the tokens
 * that did the real damage were the broad ones it had never heard of.
 * `tokenize("DevOps")` is `["devop"]`, which named nothing, so the guard that
 * refuses a coincidental prefix could not fire and every `.dev` page matched a
 * DevOps folder. Teaching it the group names is what makes that guard work.
 *
 * Multi-word aliases ("front end", "personal finance") are deliberately not
 * split into here: a folder called "Learning" must not come to mean Machine
 * Learning. They reach a node by whole-name match instead.
 */
const NODE_BY_TOKEN: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const group of TOPIC_GROUPS) {
    for (const alias of [group.name, ...group.aliases]) {
      const tokens = tokenize(alias);
      if (tokens.length !== 1) continue;
      const only = tokens[0]!;
      if (!map.has(only)) map.set(only, group.name);
    }
  }
  return map;
})();

// Title words too generic to be a folder name on their own.
const GENERIC_TITLE_WORDS = new Set([
  "introduction",
  "guide",
  "tutorial",
  "overview",
  "understanding",
  "reference",
  "documentation",
  "docs",
  "blog",
  "home",
  "welcome",
  "getting",
  "started",
  "review",
  "comparison",
  "best",
  "top",
  "ultimate",
  "complete",
  "beginner",
  "beginners",
  "example",
  "examples",
  "using",
  "build",
  "building",
  "create",
  "creating",
  "learn",
  "learning",
  "how",
  "what",
  "why",
  "when",
  "guide",
  "news",
  "update",
  "release",
  "announcing",
  "deep",
  "dive",
]);

/** Build a token→weight map from a context, weighting the strongest topical
 *  fields (title, headings) over weaker ones (path). Uses max-weight per token
 *  so a term appearing in several fields isn't double-counted. */
function weightedTopicTokens(ctx: BookmarkContext): Map<string, number> {
  const m = new Map<string, number>();
  const add = (toks: readonly string[], w: number): void => {
    for (const t of toks) m.set(t, Math.max(m.get(t) ?? 0, w));
  };
  add(tokenize(ctx.title), 3);
  for (const h of ctx.headings ?? []) add(tokenize(h), 3);
  if (ctx.siteName) add(tokenize(ctx.siteName), 2);
  if (ctx.host) add(tokenize(ctx.host), 2);
  if (ctx.description) add(tokenize(ctx.description), 1);
  add(ctx.tokens, 1); // path + anything else already collected
  return m;
}

function salientTitleTopic(ctx: BookmarkContext): string | null {
  const hostTokens = new Set(ctx.host ? tokenize(ctx.host) : []);
  if (hostTokens.size === 0) return null;
  for (const word of ctx.title.split(/\s+/)) {
    const w = word.replace(/[^\p{L}\p{N}]/gu, "");
    const lower = w.toLowerCase();
    if (w.length < 3 || w.length > 24) continue;
    if (!/^[A-Z0-9]/.test(w)) continue;
    if (LOWER_WORDS.has(lower) || STOP_WORDS.has(lower) || GENERIC_TITLE_WORDS.has(lower)) continue;
    const base = tokenize(w)[0];
    if (base && hostTokens.has(base)) return standardizeFolderName(w);
  }
  return null;
}

interface TopicResult {
  name: string;
  confidence: number;
}

/**
 * Derive a SPECIFIC topic folder for a page from its context (title, host, path,
 * and any page-content signals). Returns null when no specific topic is clear —
 * the caller then falls back to a broad category, then the tidy default.
 */
export function deriveTopicFolder(ctx: BookmarkContext): TopicResult | null {
  const weights = weightedTopicTokens(ctx);

  let best: { topic: string } | null = null;
  let bestScore = 0;
  for (const entry of TOPIC_LEXICON_NORM) {
    let score = 0;
    for (const kw of entry.keys) score += weights.get(kw) ?? 0;
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }
  // A single strong-field hit (title/heading = 3, host/site = 2) is enough.
  if (best && bestScore >= 2) {
    return { name: best.topic, confidence: bestScore >= 3 ? 0.74 : 0.62 };
  }

  // Long tail: a distinctive, site-corroborated proper noun from the title.
  const salient = salientTitleTopic(ctx);
  if (salient && salient !== DEFAULT_FOLDER_NAME) {
    return { name: salient, confidence: 0.55 };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Heuristic classifier — the fully-offline fallback. Prefers an existing folder
// by token overlap; else a SPECIFIC topic (deriveTopicFolder); else a clean
// STANDARD_CATEGORIES bucket; else the tidy default folder. Always produces a
// usable, well-named decision so the feature works with no AI at all.
// ---------------------------------------------------------------------------

/** How much of an existing folder's name a page must cover before that folder is
 *  reused rather than a new one proposed. 0.5 = half the name; for the common
 *  one-word folder ("React", "Kubernetes") that means its word is on the page. */
const FOLDER_REUSE_MIN_COVERAGE = 0.5;

/**
 * How much of `folderName` the page covers, 0..1. Zero when the only words in
 * common come from page signals (a heading, a meta description): the title and
 * the host are the bookmark's own identity, and a word in an h2 must never
 * outweigh them.
 */
export function folderCoverage(ctx: BookmarkContext, folderName: string): number {
  const folderTokens = new Set(tokenize(folderName));
  if (folderTokens.size === 0) return 0;
  const coverage = softOverlap(folderTokens, new Set(ctx.tokens)) / folderTokens.size;
  if (coverage === 0) return 0;
  return softOverlap(folderTokens, new Set(ctx.coreTokens ?? ctx.tokens)) === 0 ? 0 : coverage;
}

/** Whether the page belongs in a folder of this name, by the same rule the
 *  offline matcher uses to reuse a folder the user already has. */
export function fitsFolderName(ctx: BookmarkContext, folderName: string): boolean {
  return folderCoverage(ctx, folderName) >= FOLDER_REUSE_MIN_COVERAGE;
}

export function classifyHeuristic(
  ctx: BookmarkContext,
  candidates: readonly FolderCandidate[],
): BookmarkDecision {
  const coreTokens = new Set(ctx.coreTokens ?? ctx.tokens);

  // 1) Reuse the best-matching existing folder.
  //
  // Scored by how much of the FOLDER'S NAME the page covers — not by Jaccard
  // similarity between the two token sets, which is what this used to do and
  // which was self-defeating.
  //
  // Jaccard's denominator is |ctx| + |folder| - |overlap|. `withPageSignals`
  // merges the meta description, up to four headings, the keywords and the site
  // name into ctx.tokens, so a real page arrives with 40-60 tokens while a
  // folder named "React" contributes exactly one. A page that plainly belongs in
  // "React" therefore scored 1/(50+1-1) ≈ 0.02 against this 0.2 gate. The gate
  // was unreachable, and — the part that made it hard to spot — THE BETTER THE
  // PAGE METADATA, THE WORSE THE SCORE. The enrichment added to sharpen
  // classification was the thing suppressing folder reuse.
  //
  // Downstream that did not misfile much, because `consolidate` maps the
  // proposed name back onto the existing folder. What it did was spread the
  // low `create_new` confidence through, so every save was announced as a
  // "best guess" about a folder we had filed into twenty times, and the user's
  // rational response was to turn the confidence threshold down.
  //
  // Coverage asks the question that actually matters — "is this folder's
  // subject present on this page?" — and is unaffected by how much else the
  // page happens to say.
  let best: FolderCandidate | null = null;
  let bestScore = 0;
  for (const folder of candidates) {
    // A folder matched ONLY by page-signal tokens is not a match — see
    // `folderCoverage`. That also keeps the prefix-aware tokenMatch from
    // reaching further than it should now that coverage scores a single
    // matched token at 1.0 rather than 0.02.
    const coverage = folderCoverage(ctx, folder.name);
    if (coverage === 0) continue;
    // A tiny nudge for folders we've used before, so ties resolve toward the
    // user's established home for a topic rather than flapping.
    const score = coverage + Math.min(0.05, (folder.count ?? 0) * 0.005);
    if (score > bestScore) {
      best = folder;
      bestScore = score;
    }
  }
  // Half the folder's name present, which for the common one-word folder means
  // its word is on the page. Read against coverage this is a real threshold;
  // read against the old Jaccard score, 0.2 was unreachable.
  if (best && bestScore >= FOLDER_REUSE_MIN_COVERAGE) {
    // Collect evidence only for the winner. The matching host or path word
    // can come well after the first few words of the title.
    const evidence = new Set<string>();
    softOverlap(new Set(tokenize(best.name)), new Set(ctx.tokens), evidence);
    return {
      action: "use_existing",
      folderName: best.name,
      confidence: Math.min(0.9, 0.5 + bestScore),
      rationale: filingRationale.matches(best.name, [...evidence].slice(0, 3)),
    };
  }

  const coreCtx: BookmarkContext = {
    ...ctx,
    tokens: [...coreTokens],
    headings: [],
    description: "",
  };
  const coreTopic = deriveTopicFolder(coreCtx);
  if (coreTopic) {
    const chain = nodeChain(coreTopic.name);
    for (let rung = 1; rung < chain.length; rung += 1) {
      const node = chain[rung]!;
      const owned = candidates.find((c) => anchorFolder(c.name) === node);
      if (!owned) continue;
      return {
        action: "use_existing",
        folderName: owned.name,
        // Below a literal name match (0.9): this is an inference about what the
        // folder is FOR, and one rung of remove costs a little certainty.
        confidence: Math.max(0.55, Math.min(0.85, coreTopic.confidence - 0.04 * rung)),
        rationale: filingRationale.belongs(coreTopic.name, owned.name),
      };
    }
  }

  // 2) No existing fit → a SPECIFIC topic folder named after the page's subject
  // (technology / product / topic), derived from its title, site, and content.
  const topic = deriveTopicFolder(ctx);
  if (topic) {
    return {
      action: "create_new",
      folderName: standardizeFolderName(topic.name),
      confidence: topic.confidence,
      rationale: filingRationale.topic(topic.name),
    };
  }

  // 3) No specific topic → a clean, broad standard category as the bucket.
  const category = matchStandardCategory(ctx);
  if (category) {
    return {
      action: "create_new",
      folderName: standardizeFolderName(category),
      confidence: 0.6,
      rationale: filingRationale.category(category),
    };
  }

  return {
    action: "create_new",
    folderName: DEFAULT_FOLDER_NAME,
    confidence: 0.4,
    rationale: filingRationale.fallback(),
  };
}

// ---------------------------------------------------------------------------
// Filing memory — the ledger of what the user actually wanted.
//
// Before this existed, Smart Bookmarks had exactly one bit of memory about its
// user and it could only go down: recordFolderUse incremented a per-folder
// counter and recordUndoFeedback decremented it. A correction recorded THAT A
// FOLDER WAS WRONG and never WHAT WAS RIGHT, so every classification defect was
// permanent. php.net went to "Read Later" today, and again tomorrow, and again
// the day after, because "php" was a stop word — and no amount of the user
// fixing it changed anything. That particular stop word is gone now, but the
// shape of the bug is not: the ledger is what makes the system survive the
// eighth lexicon gap nobody has found yet.
//
// The ledger is consulted BEFORE any classifier runs. A hit short-circuits the
// whole pipeline: no model call, no lexicon, no scoring. That is what makes it
// cheap enough to always check and valuable enough to always write.
//
// Three key granularities, most-specific first. The specificity ordering is the
// whole design — a single host is often several topics (github.com,
// medium.com, youtube.com), so a host+path rule has to be able to beat a host
// rule, and a host rule has to beat a bare topic token.
// ---------------------------------------------------------------------------

export const FILING_RULE_SCOPES = ["hostPath", "host", "token"] as const;

export type FilingRuleScope = (typeof FILING_RULE_SCOPES)[number];

export const FilingRuleSchema = z
  .object({
    scope: z.enum(FILING_RULE_SCOPES),
    /** The matched key: "github.com/vercel", "php.net", or a bare token. */
    key: z.string().min(1).max(200),
    /** The folder the user actually wanted. Display form, not normalized. */
    folderName: z.string().min(1).max(BOOKMARK_LIMITS.MAX_FOLDER_NAME_CHARS),
    /** Times this rule was confirmed — filed there and not corrected away. */
    hits: z.number().int().nonnegative(),
    /** Times the user moved a bookmark OUT of what this rule chose. */
    misses: z.number().int().nonnegative(),
    lastUsed: z.number().int().nonnegative(),
    /** True when the user taught it directly (a move, an undo) rather than it
     *  being inferred from an uncorrected filing. Direct evidence outranks
     *  inferred evidence, and is never retired by a single contradiction. */
    taught: z.boolean().default(false),
  })
  .strict();

export type FilingRule = z.infer<typeof FilingRuleSchema>;

/** The host+first-path-segment key for a URL, or null when there is no path to
 *  speak of. "https://github.com/vercel/next.js" -> "github.com/vercel". */
export function hostPathKey(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (!host) return null;
    const seg = u.pathname.split("/").filter(Boolean)[0];
    if (!seg) return null;
    // Bounded: a pathological first segment must not become a 4KB ledger key.
    return `${host}/${seg.slice(0, 80).toLowerCase()}`;
  } catch {
    return null;
  }
}

/** The bare-host key for a URL, or null when unparseable. */
export function hostKey(url: string): string | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    return host || null;
  } catch {
    return null;
  }
}

/** Every key a page could match, most specific first. The order here IS the
 *  precedence order in {@link matchFilingMemory}. */
export function filingKeysFor(ctx: BookmarkContext): { scope: FilingRuleScope; key: string }[] {
  const out: { scope: FilingRuleScope; key: string }[] = [];
  const hp = hostPathKey(ctx.url);
  if (hp) out.push({ scope: "hostPath", key: hp });
  const h = hostKey(ctx.url);
  if (h) out.push({ scope: "host", key: h });
  // Token rules are the long tail — a topic that follows the user across sites.
  // Only CORE tokens qualify: a word that appeared in a meta description is not
  // what the bookmark is about, and letting page signals mint token rules would
  // fill the ledger with noise within a week.
  for (const t of ctx.coreTokens ?? ctx.tokens) out.push({ scope: "token", key: t });
  return out;
}

interface FilingMemoryHit {
  rule: FilingRule;
  /** 0..1, higher for more specific scopes and more corroboration. */
  confidence: number;
}

/** How much evidence a rule needs before it is allowed to decide, by scope.
 *  A host the user has corrected once is strong evidence about that host; a
 *  bare token seen once is barely evidence at all. */
const MIN_HITS: Record<FilingRuleScope, number> = { hostPath: 1, host: 1, token: 2 };

/**
 * The same thresholds for a rule the user never actually stated.
 *
 * `learnFiling(..., taught: false)` runs after every uncorrected filing — "we
 * put it there and nobody complained" — and it writes at `hits: 1`. Against a
 * `MIN_HITS.host` of 1 that made ONE silent, unremarked filing into a decisive
 * 0.88-confidence rule for the whole host, consulted before every classifier
 * and short-circuiting all of them.
 *
 * That is how a classification bug became permanent policy. A token collision
 * filed the first svelte.dev page into "DevOps"; the inferred rule written
 * immediately afterwards then filed every later svelte.dev page there through
 * the memory path — so fixing the collision would NOT have helped anyone who
 * had already saved one page from that host. The wrong answer had been
 * promoted out of the reach of the fix.
 *
 * An inference needs corroboration; a statement does not. "The user moved this
 * here" is a fact about what they want, and one is enough. "We guessed and
 * heard nothing back" is not evidence of agreement — most of the time nobody
 * was looking.
 */
const MIN_HITS_INFERRED: Record<FilingRuleScope, number> = { hostPath: 2, host: 2, token: 3 };

/** The bar this rule has to clear, given how it was learned. */
function minHitsFor(rule: FilingRule): number {
  return rule.taught ? MIN_HITS[rule.scope] : MIN_HITS_INFERRED[rule.scope];
}

const BASE_CONFIDENCE: Record<FilingRuleScope, number> = {
  hostPath: 0.92,
  host: 0.88,
  token: 0.78,
};

/** A rule is live unless the user has contradicted it enough times. A TAUGHT
 *  rule survives one contradiction, because the user stating something directly
 *  outranks us inferring the opposite. */
export function isRuleLive(rule: FilingRule): boolean {
  const budget = rule.taught
    ? BOOKMARK_LIMITS.RULE_RETIRE_MISSES + 1
    : BOOKMARK_LIMITS.RULE_RETIRE_MISSES;
  return rule.misses < budget;
}

/**
 * Find the best learned answer for a page, or null.
 *
 * Pure, so it is trivially testable and can run in any context. Rules are
 * consulted most-specific-first and the FIRST live match wins outright — this
 * is deliberately not a scoring blend. A user who taught us "github.com/vercel
 * goes in Next.js" means it regardless of what a weaker host rule says, and a
 * ledger whose answers can be out-voted by accumulated weak evidence is one the
 * user cannot reason about.
 */
export function matchFilingMemory(
  ctx: BookmarkContext,
  rules: readonly FilingRule[],
): FilingMemoryHit | null {
  if (rules.length === 0) return null;
  const index = new Map<string, FilingRule>();
  for (const r of rules) index.set(`${r.scope} ${r.key}`, r);

  for (const { scope, key } of filingKeysFor(ctx)) {
    const rule = index.get(`${scope} ${key}`);
    if (!rule) continue;
    if (!isRuleLive(rule)) continue;
    const floor = minHitsFor(rule);
    if (rule.hits < floor) continue;
    // Corroboration nudges confidence up, but never to certainty: the ledger
    // records what the user did, not what is true, and a folder can be renamed
    // or deleted out from under a rule at any time.
    const bonus = Math.min(0.06, (rule.hits - floor) * 0.02);
    const penalty = rule.misses * 0.05;
    const confidence = Math.max(0.5, Math.min(0.98, BASE_CONFIDENCE[scope] + bonus - penalty));
    return { rule, confidence };
  }
  return null;
}

/** Turn a hit into the decision the rest of the pipeline speaks. `existing` is
 *  the current candidate set, so a rule pointing at a folder the user has since
 *  deleted proposes creating it again rather than naming a folder that is not
 *  there — the same self-correction `consolidate` does for the model. */
export function filingMemoryDecision(
  hit: FilingMemoryHit,
  existing: readonly FolderCandidate[],
): BookmarkDecision {
  const norm = normalizeFolderName(hit.rule.folderName);
  const match = existing.find((c) => normalizeFolderName(c.name) === norm);
  return {
    action: match ? "use_existing" : "create_new",
    folderName: match ? match.name : hit.rule.folderName,
    confidence: hit.confidence,
    rationale: filingRationale.memory(hit.rule.key, hit.rule.folderName, Boolean(match)),
  };
}
