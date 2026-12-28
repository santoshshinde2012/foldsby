import { tokenize, TOPIC_LEXICON } from "../../shared/bookmarks";

interface EverydayTopic {
  topic: string;
  aliases: readonly string[];
  keywords: readonly string[];
}

/** Reviewed everyday subjects. Kept out of the folder-naming lexicon so
 *  creating a new folder still prefers a specific technology or a user name. */
const EVERYDAY: readonly EverydayTopic[] = [
  {
    topic: "Travel",
    aliases: ["travel", "viajes", "viaje", "旅行", "путешествия", "reisen", "voyage"],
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
    ],
  },
  {
    topic: "Cooking",
    aliases: ["cooking", "kochen", "cuisine", "烹饪", "طبخ", "recipes", "recetas"],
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
    ],
  },
  {
    topic: "Personal Finance",
    aliases: ["finance", "finanzen", "finanzas", "финансы", "money"],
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
    ],
  },
  {
    topic: "Health",
    aliases: ["health", "santé", "sante", "salud", "स्वास्थ्य", "gesundheit"],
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
    ],
  },
  {
    topic: "Shopping",
    aliases: ["shopping", "compras", "einkaufen", "購入"],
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
    ],
  },
  {
    topic: "News",
    aliases: ["news", "actualités", "actualites", "noticias", "nachrichten", "ニュース"],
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
    ],
  },
  {
    topic: "Work",
    aliases: ["work", "arbeit", "trabajo", "travail", "仕事"],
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
    ],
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
      "versus",
      "review",
      "reviews",
      "comparison",
      "checklist",
      "best",
      "guide",
    ].join(" "),
  ),
);

const KEYS = EVERYDAY.map((entry) => ({
  topic: entry.topic,
  aliases: new Set(entry.aliases.flatMap((alias) => tokenize(alias))),
  keys: new Set(entry.keywords.flatMap((keyword) => tokenize(keyword))),
}));

export function isRankStop(term: string): boolean {
  return STOP.has(term);
}

/** Best everyday topic, or undefined when two subjects tie. */
export function everydayTopic(terms: readonly string[]): string | undefined {
  const bag = new Set(terms);
  let best: string | undefined;
  let bestScore = 0;
  let tied = false;
  for (const entry of KEYS) {
    let score = 0;
    for (const key of entry.keys) if (bag.has(key)) score += 1;
    if (score > bestScore) {
      best = entry.topic;
      bestScore = score;
      tied = false;
    } else if (score > 0 && score === bestScore) {
      tied = true;
    }
  }
  if (bestScore > 0 && tied) {
    const specific = KEYS.filter((entry) => {
      const hits = [...entry.keys].filter((key) => bag.has(key));
      return hits.some((hit) => !WEAK_FINANCE.has(hit));
    });
    if (specific.length === 1) return specific[0]!.topic;
  }
  if (best === "Personal Finance") {
    const hits = [...(KEYS.find((entry) => entry.topic === best)?.keys ?? [])].filter((key) =>
      bag.has(key),
    );
    if (hits.length > 0 && hits.every((hit) => WEAK_FINANCE.has(hit))) return undefined;
  }
  return bestScore > 0 && !tied ? best : undefined;
}

export function everydayTerms(topic: string | undefined): Set<string> {
  if (!topic) return new Set();
  const entry = KEYS.find((item) => item.topic === topic);
  return entry ? new Set(entry.keys) : new Set();
}

export function folderFitsEveryday(folderName: string, topic: string | undefined): boolean {
  if (!topic) return false;
  const entry = KEYS.find((item) => item.topic === topic);
  if (!entry) return false;
  const names = new Set(tokenize(folderName));
  for (const alias of entry.aliases) if (names.has(alias)) return true;
  return false;
}

/** Finance words that also appear on ordinary travel and garden pages. */
export function weakFinanceHit(terms: readonly string[]): boolean {
  const bag = new Set(terms);
  const finance = KEYS.find((item) => item.topic === "Personal Finance");
  const hits = [
    ...(finance ? [...finance.keys].filter((key) => bag.has(key)) : []),
    ...(bag.has("stock") ? ["stock"] : []),
  ];
  return (
    hits.length > 0 &&
    hits.every(
      (key) => key === "budget" || key === "saving" || key === "savings" || key === "stock",
    )
  );
}

const WEAK_TECH = new Set(tokenize("rail rails spring node"));
const WEAK_FINANCE = new Set(["budget", "saving", "savings", "stock"]);

/** A technology guess based only on a common word should not outrank an everyday subject. */
export function weakTechHit(topic: string | undefined, terms: readonly string[]): boolean {
  if (!topic) return false;
  const entry = TOPIC_LEXICON.find((item) => item.topic === topic);
  if (!entry) return false;
  const keys = new Set(entry.keywords.flatMap((keyword) => tokenize(keyword)));
  const hits = [...keys].filter((key) => terms.includes(key));
  return hits.length > 0 && hits.every((hit) => WEAK_TECH.has(hit));
}

export function titleScript(text: string): string {
  if (/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u.test(text)) return "cjk";
  if (/\p{Script=Cyrillic}/u.test(text)) return "cyrillic";
  if (/\p{Script=Devanagari}/u.test(text)) return "devanagari";
  if (/\p{Script=Arabic}/u.test(text)) return "arabic";
  return "latin";
}

export function sameScript(folderName: string, title: string): boolean {
  return titleScript(folderName) === titleScript(title);
}
