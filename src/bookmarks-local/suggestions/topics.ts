import { tokenize, TOPIC_LEXICON } from "../../shared/bookmarks";

interface EverydayTopic {
  topic: string;
  aliases: readonly string[];
  keywords: readonly string[];
  /** Words with common non-topic senses. One of these alone is not enough. */
  weak: readonly string[];
}

/** Reviewed everyday subjects. Kept out of the folder-naming lexicon so
 *  creating a new folder still prefers a specific technology or a user name. */
const EVERYDAY: readonly EverydayTopic[] = [
  {
    topic: "Travel",
    aliases: [
      "travel",
      "viajes",
      "viaje",
      "旅行",
      "путешествия",
      "reisen",
      "voyage",
      "여행",
      "यात्रा",
      "رحلات",
    ],
    keywords: [
      "travel",
      "flight",
      "flights",
      "hotel",
      "hotels",
      "itinerary",
      "neighborhood",
      "neighborhoods",
      "sightseeing",
      "visa",
      "visado",
      "packing",
      "airport",
      "rail",
      "train",
      "tren",
      "viaje",
      "viajes",
      "vuelo",
      "hotel",
      "reise",
      "flug",
      "bahnhof",
      "旅行",
      "観光",
      "空港",
      "新幹線",
      "旅館",
      "маршрут",
      "поезд",
      "виза",
      "отель",
      "путешеств",
      "여행",
      "항공",
      "호텔",
      "관광",
      "여정",
      "यात्रा",
      "رحلة",
      "فندق",
    ],
    weak: ["neighborhood", "neighborhoods", "visa", "visado", "train", "tren", "виза", "поезд"],
  },
  {
    topic: "Cooking",
    aliases: ["cooking", "kochen", "cuisine", "烹饪", "طبخ", "recipes", "recetas", "요리"],
    keywords: [
      "recipe",
      "recipes",
      "cook",
      "cooking",
      "bake",
      "baking",
      "pasta",
      "soup",
      "bread",
      "sauce",
      "chicken",
      "roast",
      "curry",
      "stew",
      "risotto",
      "cookie",
      "cookies",
      "broth",
      "stockpot",
      "rezept",
      "kochen",
      "backen",
      "suppe",
      "recette",
      "recettes",
      "cuisine",
      "poulet",
      "tarte",
      "bouillon",
      "pain",
      "soupe",
      "confiture",
      "gratin",
      "crepe",
      "crepes",
      "lentille",
      "lentilles",
      "oignon",
      "oignons",
      "烹饪",
      "做法",
      "红烧",
      "饺子",
      "طبخ",
      "وصفة",
      "خبز",
      "요리",
      "레시피",
      "김치",
      "찌개",
    ],
    weak: ["cookie", "cookies", "pain", "chicken", "sauce"],
  },
  {
    topic: "Personal Finance",
    aliases: ["finance", "finanzen", "finanzas", "финансы", "money", "금융"],
    keywords: [
      "budget",
      "savings",
      "mortgage",
      "retirement",
      "investing",
      "invoice",
      "sparen",
      "steuer",
      "konto",
      "zinsen",
      "rente",
      "etf",
      "girokonto",
      "tagesgeld",
      "baufinanzierung",
      "steuererklärung",
      "steuererklarung",
      "altersvorsorge",
      "haushaltsbuch",
      "dividende",
      "dividenden",
      "notgroschen",
      "ahorro",
      "hipoteca",
      "presupuesto",
      "금융",
      "저축",
      "예산",
    ],
    weak: ["budget", "savings", "presupuesto", "예산"],
  },
  {
    topic: "Health",
    aliases: ["health", "santé", "sante", "salud", "स्वास्थ्य", "gesundheit", "건강"],
    keywords: [
      "health",
      "sleep",
      "exercise",
      "nutrition",
      "allergy",
      "hydration",
      "workout",
      "sommeil",
      "santé",
      "sante",
      "nutrition",
      "tension",
      "hydratation",
      "allergie",
      "allergies",
      "posture",
      "vitamine",
      "récupération",
      "recuperation",
      "walking",
      "batch",
      "salud",
      "sueño",
      "नींद",
      "व्यायाम",
      "स्वास्थ्य",
      "건강",
      "수면",
      "운동",
    ],
    weak: ["walking", "batch"],
  },
  {
    topic: "Shopping",
    aliases: ["shopping", "compras", "einkaufen", "購入", "쇼핑"],
    keywords: [
      "shopping",
      "deal",
      "deals",
      "wishlist",
      "warranty",
      "refund",
      "compras",
      "rebajas",
      "devoluciones",
      "oferta",
      "kaufen",
      "쇼핑",
    ],
    weak: ["deal", "deals"],
  },
  {
    topic: "News",
    aliases: ["news", "actualités", "actualites", "noticias", "nachrichten", "ニュース", "뉴스"],
    keywords: [
      "news",
      "headline",
      "headlines",
      "briefing",
      "election",
      "elections",
      "actualités",
      "actualites",
      "noticias",
      "뉴스",
    ],
    weak: ["briefing"],
  },
  {
    topic: "Work",
    aliases: ["work", "arbeit", "trabajo", "travail", "仕事", "업무"],
    keywords: [
      "meeting",
      "meetings",
      "hiring",
      "onboarding",
      "roadmap",
      "standup",
      "arbeit",
      "bewerbung",
      "trabajo",
      "réunion",
      "업무",
      "회의",
    ],
    weak: ["meeting", "meetings", "회의"],
  },
];

const STOP = new Set(
  tokenize(
    [
      "para",
      "por",
      "con",
      "del",
      "las",
      "los",
      "una",
      "unos",
      "unas",
      "como",
      "más",
      "mas",
      "pero",
      "sus",
      "pour",
      "avec",
      "dans",
      "des",
      "les",
      "une",
      "aux",
      "sur",
      "par",
      "est",
      "que",
      "qui",
      "der",
      "die",
      "das",
      "und",
      "mit",
      "für",
      "von",
      "den",
      "dem",
      "ein",
      "eine",
      "einer",
      "einem",
      "einen",
      "auf",
      "aus",
      "bei",
      "nach",
      "über",
      "oder",
      "auch",
      "nicht",
      "sich",
      "de",
      "la",
      "le",
      "el",
      "en",
      "y",
      "et",
      "du",
      "comparison",
      "versus",
      "checklist",
      "best",
      "guide",
      "review",
      "reviews",
    ].join(" "),
  ),
);

const KEYS = EVERYDAY.map((entry) => ({
  topic: entry.topic,
  aliases: new Set(entry.aliases.flatMap((alias) => tokenize(alias))),
  keys: new Set(entry.keywords.flatMap((keyword) => tokenize(keyword))),
  weak: new Set(entry.weak.flatMap((keyword) => tokenize(keyword))),
}));

export function isRankStop(term: string): boolean {
  return STOP.has(term);
}

const AMBIGUOUS = new Set(
  KEYS.flatMap((entry) => [...entry.weak]).concat(tokenize("stock stocks saving")),
);

/** Ambiguous words need a second cue before they can decide a topic or a vote. */
export function isAmbiguousTerm(term: string): boolean {
  return AMBIGUOUS.has(term);
}

function topicScore(
  entry: (typeof KEYS)[number],
  bag: ReadonlySet<string>,
): { strong: number; weak: number } {
  let strong = 0;
  let weak = 0;
  for (const key of entry.keys) {
    if (!bag.has(key)) continue;
    if (entry.weak.has(key)) weak += 1;
    else strong += 1;
  }
  return { strong, weak };
}

/** A topic is decisive only with a strong cue, or two independent weak cues. */
function decisive(score: { strong: number; weak: number }): boolean {
  return score.strong > 0 || score.weak >= 2;
}

function rankScore(score: { strong: number; weak: number }): number {
  return score.strong * 2 + score.weak;
}

/** Best everyday topic, or undefined when evidence is weak or two subjects tie. */
export function everydayTopic(terms: readonly string[]): string | undefined {
  const bag = new Set(terms);
  if (bag.has("batch") && (bag.has("cook") || bag.has("cooking"))) return undefined;
  let best: string | undefined;
  let bestScore = 0;
  let tied = false;
  for (const entry of KEYS) {
    const scored = topicScore(entry, bag);
    if (!decisive(scored)) continue;
    const score = rankScore(scored);
    if (score > bestScore) {
      best = entry.topic;
      bestScore = score;
      tied = false;
    } else if (score > 0 && score === bestScore) {
      tied = true;
    }
  }
  return bestScore > 0 && !tied ? best : undefined;
}

export function everydayTerms(topic: string | undefined): Set<string> {
  if (!topic) return new Set();
  const entry = KEYS.find((item) => item.topic === topic);
  return entry ? new Set(entry.keys) : new Set();
}

export function topicKeywords(topic: string | undefined): Set<string> {
  if (!topic) return new Set();
  const everyday = everydayTerms(topic);
  if (everyday.size) return everyday;
  const entry = TOPIC_LEXICON.find((item) => item.topic === topic);
  return new Set(entry ? entry.keywords.flatMap(tokenize) : tokenize(topic));
}

export function folderFitsEveryday(folderName: string, topic: string | undefined): boolean {
  if (!topic) return false;
  const entry = KEYS.find((item) => item.topic === topic);
  if (!entry) return false;
  const names = new Set(tokenize(folderName));
  for (const alias of entry.aliases) if (names.has(alias)) return true;
  return false;
}

/** True when enough pages in a folder carry the topic, whatever the folder is named. */
export function contentsSupportTopic(
  pageTerms: readonly (readonly string[])[],
  topic: string | undefined,
): boolean {
  if (!topic || pageTerms.length < 2) return false;
  const keys = topicKeywords(topic);
  if (!keys.size) return false;
  let hits = 0;
  for (const terms of pageTerms) {
    if (terms.some((term) => keys.has(term))) hits += 1;
  }
  return hits >= 2 && hits * 5 >= pageTerms.length * 2;
}

/** Finance words that also appear on ordinary travel and garden pages. */
export function weakFinanceHit(terms: readonly string[]): boolean {
  const bag = new Set(terms);
  const finance = KEYS.find((item) => item.topic === "Personal Finance");
  if (!finance) return false;
  const hits = [...finance.keys].filter((key) => bag.has(key));
  const investing = terms.filter((term) => term === "stock");
  const all = [...hits, ...investing];
  return all.length > 0 && all.every((key) => finance.weak.has(key) || key === "stock");
}

const WEAK_TECH = new Set(tokenize("rail rails spring node"));

/** A technology guess based only on a common word should not outrank an everyday subject. */
export function weakTechHit(topic: string | undefined, terms: readonly string[]): boolean {
  if (!topic) return false;
  const entry = TOPIC_LEXICON.find((item) => item.topic === topic);
  if (!entry) return false;
  const keys = new Set(entry.keywords.flatMap((keyword) => tokenize(keyword)));
  const hits = [...keys].filter((key) => terms.includes(key));
  return hits.length > 0 && hits.every((hit) => WEAK_TECH.has(hit) || isAmbiguousTerm(hit));
}

export function titleScript(text: string): string {
  if (/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u.test(text)) return "cjk";
  if (/\p{Script=Hangul}/u.test(text)) return "hangul";
  if (/\p{Script=Cyrillic}/u.test(text)) return "cyrillic";
  if (/\p{Script=Devanagari}/u.test(text)) return "devanagari";
  if (/\p{Script=Arabic}/u.test(text)) return "arabic";
  return "latin";
}

/** Mixed-script libraries are normal. Script is a tie-breaker, never a veto. */
export function sameScript(folderName: string, title: string): boolean {
  return titleScript(folderName) === titleScript(title);
}

export function scriptAffinity(folderName: string, title: string): number {
  if (sameScript(folderName, title)) return 2;
  if (titleScript(folderName) === "latin" || titleScript(title) === "latin") return 1;
  return 0;
}
