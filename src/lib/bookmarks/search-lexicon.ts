import { uiLanguage, uiProductLanguage } from "@/i18n";
import type { LanguageId } from "@/shared";

/** A window relative to today that a phrase names on its own. */
export type RelativeWindow =
  | "today"
  | "yesterday"
  | "thisWeek"
  | "lastWeek"
  | "thisMonth"
  | "lastMonth"
  | "thisYear"
  | "lastYear";

export type Season = "spring" | "summer" | "autumn" | "winter";

/** Words around a month or season name, by what they make of it. */
interface Markers {
  /** "in March": makes a bare name a date. */
  readonly in?: readonly string[];
  /** "since March": a date, and a window running up to today. */
  readonly since?: readonly string[];
  /** The previous one — "last March" (the most recent one that has ended). */
  readonly last?: readonly string[];
  /** The current or most recent one — "this March". */
  readonly this?: readonly string[];
  /** Explicitly last calendar year's — 去年の3月, 작년 봄. */
  readonly lastYear?: readonly string[];
  /** Explicitly this calendar year's — 今年の春. */
  readonly thisYear?: readonly string[];
  /** Articles that may stand between the marker and the name: "l'été", "el verano". */
  readonly articles?: readonly string[];
}

export interface SearchLexicon {
  /** BCP 47 tag the month names are read from (Intl.DateTimeFormat). */
  readonly intl: string;
  /**
   * How words are delimited, which decides where a phrase may start and end:
   *   spaced    — a word boundary on both sides;
   *   particles — a boundary before only: Korean attaches particles to the
   *               word they follow ("지난주에", "봄에");
   *   unspaced  — no boundaries at all: Japanese and Chinese.
   */
  readonly words: "spaced" | "particles" | "unspaced";
  /** Function words: scored as soft terms, never required by the AND gate. */
  readonly filler: readonly string[];
  /** Phrases that name a window by themselves. */
  readonly relative: Readonly<Record<RelativeWindow, readonly string[]>>;
  /** Every form of each season name worth matching. */
  readonly seasons: Readonly<Record<Season, readonly string[]>>;
  /** Season forms that already mean "in <season>" (ru весной, pl wiosną) and
   *  need no marker to be read as a date. */
  readonly datedSeasons?: Readonly<Partial<Record<Season, readonly string[]>>>;
  /** Case forms Intl does not produce, January first (ru "в марте", pl "w marcu"). */
  readonly monthExtras?: readonly (readonly string[])[];
  /** Month names are dates on their own (3月, 三月, 3월): no marker needed. */
  readonly bareMonths?: boolean;
  /** Numeric month suffix: "3月", "3월". */
  readonly monthSuffix?: string;
  /** Year suffix, for a year written BEFORE the month or alone: 2024年3月, 2024년. */
  readonly yearSuffix?: string;
  /** Words between a name and its year: "marzo del 2024". */
  readonly yearJoin?: readonly string[];
  /** Words after a year: "в марте 2024 года". */
  readonly yearTail?: readonly string[];
  /** Markers written before the name. */
  readonly before: Markers;
  /** Markers written after the name — "mars dernier", "मार्च में", "春に". */
  readonly after: Pick<Markers, "in" | "since" | "last" | "this">;
}

/** Words, space-separated: `w("le la les")`. Several strings may be passed so
 *  a long list wraps without the formatter splitting it one word per line. */
const w = (...lines: string[]): string[] => lines.join(" ").split(/\s+/).filter(Boolean);

/** Phrases, `|`-separated: `p("la semaine dernière | semaine dernière")`. */
const p = (...lines: string[]): string[] =>
  lines
    .join("|")
    .split("|")
    .map((phrase) => phrase.trim())
    .filter(Boolean);

// The two Chinese scripts share their month and season words.
const ZH_MONTHS = w("一月 二月 三月 四月 五月 六月 七月 八月 九月 十月 十一月 十二月").map((m) => [
  m,
]);

const ZH_SEASONS = {
  spring: w("春天 春季"),
  summer: w("夏天 夏季"),
  autumn: w("秋天 秋季"),
  winter: w("冬天 冬季"),
};

/**
 * Every interface language except English, which search.ts carries itself.
 * Typed against the product's language list, so a new language is a compile
 * error here until it has a table. Everything is written lowercase.
 */
export const SEARCH_LEXICONS: Readonly<Record<Exclude<LanguageId, "en">, SearchLexicon>> = {
  fr: {
    intl: "fr",
    words: "spaced",
    filler: w(
      "le la les l un une des du de d et ou à au aux en dans sur pour par avec que qui qu",
      "je j moi me m mon ma mes nous notre nos est était ai ce cet cette",
      "enregistré enregistrée sauvegardé sauvegardée favori favoris trouve trouver montre montrer cherche",
    ),
    relative: {
      today: p("aujourd'hui | aujourd’hui"),
      yesterday: p("hier"),
      thisWeek: p("cette semaine"),
      lastWeek: p("la semaine dernière | semaine dernière | la semaine passée | semaine passée"),
      thisMonth: p("ce mois-ci | ce mois ci | ce mois"),
      lastMonth: p("le mois dernier | mois dernier | le mois passé | mois passé"),
      thisYear: p("cette année"),
      lastYear: p(
        "l'année dernière | l’année dernière | année dernière | l'an dernier | l’an dernier",
        "an dernier | l'année passée | l’année passée",
      ),
    },
    seasons: { spring: w("printemps"), summer: w("été"), autumn: w("automne"), winter: w("hiver") },
    yearJoin: w("de"),
    before: {
      in: w("en au à dans pendant vers"),
      since: w("depuis"),
      this: w("ce cet cette"),
      articles: w("l' l’ le la"),
    },
    after: { last: w("dernier dernière passé passée") },
  },
  de: {
    intl: "de",
    words: "spaced",
    filler: w(
      "der die das den dem des ein eine einen einem einer eines und oder von vom zu zum zur mit",
      "für auf aus über bei nach im in am an ins ich mich mir mein meine meinen meinem wir uns",
      "unser unsere ist war habe hab hatte diese dieser dieses diesen gespeichert gespeicherte",
      "gespeicherten lesezeichen finde finden zeige zeig suche",
    ),
    relative: {
      today: p("heute"),
      yesterday: p("gestern"),
      thisWeek: p("diese woche | in dieser woche"),
      lastWeek: p(
        "letzte woche | in der letzten woche | letzten woche | vergangene woche",
        "vergangenen woche | vorige woche | vorigen woche",
      ),
      thisMonth: p("diesen monat | dieser monat | in diesem monat | diesem monat"),
      lastMonth: p(
        "letzten monat | im letzten monat | letzter monat | letztem monat | vergangenen monat",
        "vorigen monat",
      ),
      thisYear: p("dieses jahr | in diesem jahr | diesem jahr"),
      lastYear: p(
        "letztes jahr | im letzten jahr | letzten jahr | letztem jahr | vergangenes jahr",
        "vergangenen jahr | voriges jahr | vorigen jahr",
      ),
    },
    seasons: {
      spring: w("frühling frühjahr"),
      summer: w("sommer"),
      autumn: w("herbst"),
      winter: w("winter"),
    },
    before: {
      in: w("im in während um ab vom"),
      since: w("seit"),
      last: w(
        "letzten letzter letztes letztem vergangenen vergangener vergangenes vorigen voriger voriges",
      ),
      this: w("diesen dieser dieses diesem"),
    },
    after: {},
  },
  es: {
    intl: "es",
    words: "spaced",
    filler: w(
      "el la los las lo un una unos unas y o de del a al en con por para sobre que yo me mi mis",
      "nosotros nuestro nuestra es era fue este esta ese esa guardé guardado guardada marcador",
      "marcadores encuentra encontrar busca buscar muestra mostrar",
    ),
    relative: {
      today: p("hoy"),
      yesterday: p("ayer"),
      thisWeek: p("esta semana"),
      lastWeek: p("la semana pasada | semana pasada"),
      thisMonth: p("este mes"),
      lastMonth: p("el mes pasado | mes pasado"),
      thisYear: p("este año"),
      lastYear: p("el año pasado | año pasado"),
    },
    seasons: {
      spring: w("primavera"),
      summer: w("verano"),
      autumn: w("otoño"),
      winter: w("invierno"),
    },
    yearJoin: w("de del"),
    before: {
      in: w("en durante hacia"),
      since: w("desde"),
      last: w("pasado pasada"),
      this: w("este esta"),
      articles: w("el la"),
    },
    after: { last: w("pasado pasada") },
  },
  it: {
    intl: "it",
    words: "spaced",
    filler: w(
      "il lo la i gli le l un uno una e ed o di del della dei degli delle a al alla ai da dal",
      "dalla in nel nella con su sul per che io mi mio mia miei noi nostro è era ho questo questa",
      "salvato salvata segnalibro segnalibri trova trovare mostra cerca",
    ),
    relative: {
      today: p("oggi"),
      yesterday: p("ieri"),
      thisWeek: p("questa settimana"),
      lastWeek: p(
        "la settimana scorsa | settimana scorsa | la scorsa settimana | scorsa settimana",
        "la settimana passata | settimana passata",
      ),
      thisMonth: p("questo mese"),
      lastMonth: p(
        "il mese scorso | mese scorso | lo scorso mese | scorso mese | il mese passato",
        "mese passato",
      ),
      thisYear: p("quest'anno | quest’anno | questo anno"),
      lastYear: p(
        "l'anno scorso | l’anno scorso | anno scorso | lo scorso anno | scorso anno",
        "l'anno passato | l’anno passato | anno passato",
      ),
    },
    seasons: {
      spring: w("primavera"),
      summer: w("estate"),
      autumn: w("autunno"),
      winter: w("inverno"),
    },
    yearJoin: w("del"),
    before: {
      in: w("a ad in nel nell' nell’ durante verso"),
      since: w("da dal dall' dall’ dalla"),
      last: w("scorso scorsa"),
      this: w("questo questa quest' quest’"),
      articles: w("il lo la l' l’"),
    },
    after: { last: w("scorso scorsa passato passata") },
  },
  pt: {
    intl: "pt",
    words: "spaced",
    filler: w(
      "o a os as um uma uns umas e ou de do da dos das em no na nos nas com por para sobre que",
      "eu me meu minha meus minhas nós nosso é era foi este esta isso salvei salvo salva guardei",
      "guardado favorito favoritos encontrar encontre mostrar mostre procurar",
    ),
    relative: {
      today: p("hoje"),
      yesterday: p("ontem"),
      thisWeek: p("esta semana | nesta semana"),
      lastWeek: p("na semana passada | a semana passada | semana passada"),
      thisMonth: p("este mês | neste mês"),
      lastMonth: p("no mês passado | o mês passado | mês passado"),
      thisYear: p("este ano | neste ano"),
      lastYear: p("no ano passado | o ano passado | ano passado"),
    },
    seasons: {
      spring: w("primavera"),
      summer: w("verão"),
      autumn: w("outono"),
      winter: w("inverno"),
    },
    yearJoin: w("de"),
    before: {
      in: w("em no na durante"),
      since: w("desde"),
      this: w("este esta neste nesta"),
      articles: w("o a"),
    },
    after: { last: w("passado passada") },
  },
  nl: {
    intl: "nl",
    words: "spaced",
    filler: w(
      "de het een en of van voor naar in op aan bij met over dat die dit deze ik mij me mijn wij",
      "we ons onze is was heb had opgeslagen bladwijzer bladwijzers vind vinden toon zoek",
    ),
    relative: {
      today: p("vandaag"),
      yesterday: p("gisteren"),
      thisWeek: p("deze week"),
      lastWeek: p("vorige week | afgelopen week | verleden week"),
      thisMonth: p("deze maand"),
      lastMonth: p("vorige maand | afgelopen maand | verleden maand"),
      thisYear: p("dit jaar"),
      lastYear: p("vorig jaar | afgelopen jaar | verleden jaar"),
    },
    seasons: {
      spring: w("lente voorjaar"),
      summer: w("zomer"),
      autumn: w("herfst najaar"),
      winter: w("winter"),
    },
    before: {
      in: w("in tijdens rond"),
      since: w("sinds vanaf"),
      last: w("vorige vorig afgelopen verleden"),
      this: w("deze dit"),
      articles: w("de het"),
    },
    after: {},
  },
  pl: {
    intl: "pl",
    words: "spaced",
    filler: w(
      "i oraz lub albo a w we z ze na do od o dla po przez że to ten ta ja mnie mój moja moje mi",
      "my nasz nasza jest był była było zapisałem zapisałam zapisany zapisana zakładka zakładki",
      "zakładkę znajdź pokaż szukaj",
    ),
    relative: {
      today: p("dzisiaj | dziś"),
      yesterday: p("wczoraj"),
      thisWeek: p("w tym tygodniu | ten tydzień"),
      lastWeek: p(
        "w zeszłym tygodniu | zeszły tydzień | w ubiegłym tygodniu | w poprzednim tygodniu",
        "ostatni tydzień",
      ),
      thisMonth: p("w tym miesiącu | ten miesiąc"),
      lastMonth: p(
        "w zeszłym miesiącu | zeszły miesiąc | w ubiegłym miesiącu | w poprzednim miesiącu",
      ),
      thisYear: p("w tym roku | ten rok"),
      lastYear: p("w zeszłym roku | zeszły rok | w ubiegłym roku | w poprzednim roku"),
    },
    seasons: {
      spring: w("wiosna wiosny wiosnę wiośnie wiosną"),
      summer: w("lato lata lecie latem"),
      autumn: w("jesień jesieni jesienią"),
      winter: w("zima zimy zimę zimie zimą"),
    },
    datedSeasons: {
      spring: w("wiosną"),
      summer: w("latem"),
      autumn: w("jesienią"),
      winter: w("zimą"),
    },
    // Locative: "w marcu", "we wrześniu".
    monthExtras: w(
      "styczniu lutym marcu kwietniu maju czerwcu lipcu sierpniu wrześniu październiku",
      "listopadzie grudniu",
    ).map((m) => [m]),
    yearTail: w("roku r"),
    before: {
      in: w("w we podczas"),
      since: w("od"),
      last: w(
        "zeszłej zeszłego zeszłym zeszły zeszła zeszłe ubiegłej ubiegłego ubiegłym poprzedniej",
        "poprzedniego ostatniej ostatniego",
      ),
      this: w("tej tego tym ten ta to"),
    },
    after: {},
  },
  ru: {
    intl: "ru",
    words: "spaced",
    filler: w(
      "и или а в во на с со к ко по о об от до для из за у что это этот эта я мне меня мой моя",
      "мои мы наш наша был была было сохранил сохранила сохранённый сохраненный закладка",
      "закладки закладку найди найти покажи показать",
    ),
    relative: {
      today: p("сегодня"),
      yesterday: p("вчера"),
      thisWeek: p("на этой неделе | эта неделя | этой неделе"),
      lastWeek: p("на прошлой неделе | прошлая неделя | прошлой неделе | на прошедшей неделе"),
      thisMonth: p("в этом месяце | этот месяц | этом месяце"),
      lastMonth: p("в прошлом месяце | прошлый месяц | прошлом месяце"),
      thisYear: p("в этом году | этот год | этом году"),
      lastYear: p("в прошлом году | прошлый год | прошлом году"),
    },
    seasons: {
      spring: w("весна весной весну весны"),
      summer: w("лето летом лета"),
      autumn: w("осень осенью осени"),
      winter: w("зима зимой зиму зимы"),
    },
    datedSeasons: {
      spring: w("весной"),
      summer: w("летом"),
      autumn: w("осенью"),
      winter: w("зимой"),
    },
    // Prepositional: "в марте". The genitive ("с марта") comes from Intl.
    monthExtras: w(
      "январе феврале марте апреле мае июне июле августе сентябре октябре ноябре декабре",
    ).map((m) => [m]),
    yearTail: w("года г"),
    before: {
      in: w("в во"),
      since: w("с со"),
      last: w("прошлой прошлым прошлую прошлый прошлом прошедшей прошедшим"),
      this: w("этой этим этот эту этом"),
    },
    after: {},
  },
  ja: {
    intl: "ja",
    words: "unspaced",
    // Words as the segmenter cuts them: it splits ブックマーク into ブック and
    // マーク and 探して into 探, し, て, so those are not listed — a single
    // hiragana is soft on its own (search.ts `LONE_KANA`), and the rest are
    // content words in other queries.
    filler: w(
      "の に を は が で と も へ や から まで した して する です ます ました 保存 保存した",
      "私 僕 この その あの こと もの",
    ),
    relative: {
      today: p("今日 | きょう | 本日"),
      yesterday: p("昨日 | きのう"),
      thisWeek: p("今週"),
      lastWeek: p("先週"),
      thisMonth: p("今月"),
      lastMonth: p("先月"),
      thisYear: p("今年 | ことし"),
      lastYear: p("去年 | 昨年"),
    },
    seasons: { spring: w("春"), summer: w("夏"), autumn: w("秋"), winter: w("冬") },
    bareMonths: true,
    monthSuffix: "月",
    yearSuffix: "年",
    before: {
      lastYear: w("去年の 昨年の 去年 昨年"),
      thisYear: w("今年の 今年"),
      this: w("この"),
    },
    after: { in: w("に 頃 ごろ"), since: w("以降 から 以来") },
  },
  "zh-Hans": {
    intl: "zh-CN",
    words: "unspaced",
    filler: w(
      "的 了 在 我 我的 是 和 与 或 把 被 保存 保存的 收藏 收藏的 书签 找 查找 显示 那个 这个 一个 篇",
    ),
    relative: {
      today: p("今天 | 今日"),
      yesterday: p("昨天 | 昨日"),
      thisWeek: p("本周 | 这周 | 这个星期 | 本星期"),
      lastWeek: p("上周 | 上个星期 | 上星期"),
      thisMonth: p("本月 | 这个月"),
      lastMonth: p("上个月 | 上月"),
      thisYear: p("今年"),
      lastYear: p("去年"),
    },
    seasons: ZH_SEASONS,
    monthExtras: ZH_MONTHS,
    bareMonths: true,
    monthSuffix: "月",
    yearSuffix: "年",
    before: { in: w("在 于"), since: w("自从 自 从"), lastYear: w("去年"), thisYear: w("今年") },
    after: { since: w("以来 之后 以后") },
  },
  "zh-Hant": {
    intl: "zh-TW",
    words: "unspaced",
    filler: w(
      "的 了 在 我 我的 是 和 與 或 把 被 保存 保存的 收藏 收藏的 書籤 找 查找 顯示 那個 這個 一個 篇",
    ),
    relative: {
      today: p("今天 | 今日"),
      yesterday: p("昨天 | 昨日"),
      thisWeek: p("本週 | 這週 | 這個星期 | 本星期"),
      lastWeek: p("上週 | 上個星期 | 上星期"),
      thisMonth: p("本月 | 這個月"),
      lastMonth: p("上個月 | 上月"),
      thisYear: p("今年"),
      lastYear: p("去年"),
    },
    seasons: ZH_SEASONS,
    monthExtras: ZH_MONTHS,
    bareMonths: true,
    monthSuffix: "月",
    yearSuffix: "年",
    before: { in: w("在 於"), since: w("自從 自 從"), lastYear: w("去年"), thisYear: w("今年") },
    after: { since: w("以來 之後 以後") },
  },
  ko: {
    intl: "ko",
    words: "particles",
    filler: w(
      "에 에서 의 을 를 이 가 은 는 와 과 도 로 으로 저장한 저장된 저장 북마크 찾아줘 찾기 보여줘",
      "나 내 제 그 저",
    ),
    relative: {
      today: p("오늘"),
      yesterday: p("어제"),
      thisWeek: p("이번 주 | 이번주"),
      lastWeek: p("지난주 | 지난 주 | 저번 주 | 저번주"),
      thisMonth: p("이번 달 | 이번달"),
      lastMonth: p("지난달 | 지난 달 | 저번 달 | 저번달"),
      thisYear: p("올해 | 금년"),
      lastYear: p("작년 | 지난해"),
    },
    seasons: { spring: w("봄"), summer: w("여름"), autumn: w("가을"), winter: w("겨울") },
    bareMonths: true,
    monthSuffix: "월",
    yearSuffix: "년",
    before: {
      last: w("지난 저번"),
      this: w("이번"),
      lastYear: w("작년 지난해"),
      thisYear: w("올해 금년"),
    },
    after: { in: w("에 에는 쯤"), since: w("부터 이후") },
  },
  ar: {
    intl: "ar",
    words: "spaced",
    filler: w(
      "في من إلى على عن مع و أو هذا هذه التي الذي أنا لي حفظت محفوظ المحفوظة إشارة إشارات",
      "مرجعية المرجعية ابحث اعرض",
    ),
    relative: {
      today: p("اليوم"),
      yesterday: p("أمس | الأمس | بالأمس | البارحة"),
      thisWeek: p("هذا الأسبوع | هذا الاسبوع"),
      lastWeek: p("الأسبوع الماضي | الاسبوع الماضي"),
      thisMonth: p("هذا الشهر"),
      lastMonth: p("الشهر الماضي"),
      thisYear: p("هذا العام | هذه السنة"),
      lastYear: p("العام الماضي | السنة الماضية"),
    },
    seasons: {
      spring: w("الربيع ربيع"),
      summer: w("الصيف صيف"),
      autumn: w("الخريف خريف"),
      winter: w("الشتاء شتاء"),
    },
    before: { in: w("في خلال"), since: w("منذ"), this: w("هذا هذه") },
    after: { last: w("الماضي الماضية المنصرم") },
  },
  hi: {
    intl: "hi",
    words: "spaced",
    filler: w(
      "का की के को में से पर और या है था थी थे मैंने मेरा मेरी मेरे हम यह वह एक किया गया सेव",
      "बुकमार्क ढूंढो ढूँढो दिखाओ",
    ),
    relative: {
      today: p("आज"),
      // कल is also "tomorrow"; a bookmark can only have been saved in the past.
      yesterday: p("कल"),
      thisWeek: p("इस हफ़्ते | इस हफ्ते | इस सप्ताह"),
      lastWeek: p("पिछले हफ़्ते | पिछले हफ्ते | पिछले सप्ताह | पिछला हफ़्ता | पिछला हफ्ता"),
      thisMonth: p("इस महीने | इस माह"),
      lastMonth: p("पिछले महीने | पिछले माह | पिछला महीना"),
      thisYear: p("इस साल | इस वर्ष"),
      lastYear: p("पिछले साल | पिछले वर्ष | पिछला साल"),
    },
    seasons: {
      spring: w("वसंत बसंत"),
      summer: w("गर्मी गर्मियों गर्मियाँ"),
      autumn: w("पतझड़ शरद"),
      winter: w("सर्दी सर्दियों सर्दियाँ जाड़े"),
    },
    // The common spellings Intl does not use: फरवरी without the nukta, and
    // the -म्बर endings beside -ंबर.
    monthExtras: [
      [],
      w("फरवरी"),
      [],
      [],
      [],
      [],
      [],
      [],
      w("सितम्बर"),
      w("अक्तूबर"),
      w("नवम्बर"),
      w("दिसम्बर"),
    ],
    before: { last: w("पिछले पिछली पिछला"), this: w("इस इसी") },
    after: { in: w("में"), since: w("से") },
  },
};

/** Month name → 0–11 for one lexicon: Intl's standalone and in-a-date forms
 *  (they differ in Polish and Russian), plus the case forms it lacks. */
export function monthNames(lexicon: SearchLexicon): Map<string, number> {
  const out = new Map<string, number>();
  const add = (name: string, month: number): void => {
    const key = name.normalize("NFC").toLowerCase().trim();
    if (key && !out.has(key)) out.set(key, month);
  };
  for (let month = 0; month < 12; month += 1) {
    // Mid-month, at noon, so no timezone can tip it into the neighbour.
    const date = new Date(2026, month, 15, 12);
    try {
      add(new Intl.DateTimeFormat(lexicon.intl, { month: "long" }).format(date), month);
      const inDate = new Intl.DateTimeFormat(lexicon.intl, { month: "long", day: "numeric" })
        .formatToParts(date)
        .find((part) => part.type === "month")?.value;
      if (inDate && !/^\d+$/.test(inDate)) add(inDate, month);
    } catch {
      /* no locale data for this tag — the extras below still apply */
    }
    for (const extra of lexicon.monthExtras?.[month] ?? []) add(extra, month);
  }
  return out;
}

/** Regions whose meteorological seasons are the southern ones. Temperate
 *  countries only: in the tropics "summer" is not a quarter of the year anyone
 *  reasons in, and the northern default costs nothing there. */
const SOUTHERN_REGIONS: ReadonlySet<string> = new Set([
  "AR",
  "AU",
  "BR",
  "CL",
  "LS",
  "NA",
  "NZ",
  "PY",
  "SZ",
  "UY",
  "ZA",
]);

const regionOf = (tag: string): string | undefined => {
  try {
    return new Intl.Locale(tag.replace("_", "-")).region;
  } catch {
    return undefined;
  }
};

/** Whether the first of these tags that names a region names a southern one.
 *  A tag without a region is skipped, never read as northern evidence. */
export function isSouthernHemisphere(tags: readonly string[]): boolean {
  for (const tag of tags) {
    const region = regionOf(tag);
    if (region) return SOUTHERN_REGIONS.has(region.toUpperCase());
  }
  return false;
}

/** The browser's own language tag, which carries the region the interface
 *  catalog may not (`en-AU` is shown the English catalog). "" when unknown. */
function browserLanguage(): string {
  try {
    const api = (globalThis as { chrome?: { i18n?: { getUILanguage?: () => string } } }).chrome
      ?.i18n;
    return api?.getUILanguage?.() ?? "";
  } catch {
    return ""; // an orphaned context throws from every chrome.* call
  }
}

/** Which table search should read right now, and which way its seasons face. */
export function activeSearchLocale(): { language: LanguageId; southern: boolean } {
  return {
    language: uiProductLanguage(),
    southern: isSouthernHemisphere([browserLanguage(), uiLanguage()].filter(Boolean)),
  };
}
