import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { hostOf, type ManagerBookmark } from "../../lib/bookmarks/search";

/** Present only in evaluation fixtures. The store package must not contain it. */
export const INDEPENDENT_FIXTURE_MARK = "foldsby-independent-eval-do-not-ship";

export interface IndependentPage {
  title: string;
  url: string;
  tags?: string[];
  note?: string;
  pageMeta?: string;
  /** When true, leaving the page in Inbox is the correct outcome. */
  abstain?: boolean;
}

export interface IndependentFolder {
  id: string;
  name: string;
  keywords?: string;
  pages: IndependentPage[];
}

export interface IndependentLibrary {
  name: string;
  folders: IndependentFolder[];
}

function folder(id: string, name: string, extra: Partial<ManagerFolder> = {}): ManagerFolder {
  return {
    id,
    name,
    parentId: "other",
    path: `Other bookmarks / ${name}`,
    depth: 1,
    count: 0,
    totalCount: 0,
    ...extra,
  };
}

export const INDEPENDENT_ROOTS: ManagerFolder[] = [
  folder("other", "Other bookmarks", { parentId: "0", path: "Other bookmarks", depth: 0 }),
  folder("inbox", "Inbox"),
];

const page = (
  title: string,
  url: string,
  extra: Omit<IndependentPage, "title" | "url"> = {},
): IndependentPage => ({ title, url, ...extra });

/**
 * Independent suggestion library. Built before ranker changes and not used
 * to choose weights. Hosts are unique so a same-site vote cannot carry a case.
 */
export const INDEPENDENT_LIBRARY: IndependentLibrary = {
  name: "independent",
  folders: [
    {
      id: "japan-2027",
      name: "Japan 2027",
      pages: [
        page("Kyoto temple circuit", "https://ind-kyoto.example/temples"),
        page("Osaka castle grounds", "https://ind-osaka.example/castle"),
        page("Hakone mountain views", "https://ind-hakone.example/views"),
        page("Kanazawa garden walk", "https://ind-kanazawa.example/garden"),
        page("Nikko cedar avenue", "https://ind-nikko.example/cedars"),
        page("Takayama old town", "https://ind-takayama.example/old-town"),
        page("Miyajima ferry landing", "https://ind-miyajima.example/ferry"),
        page("Sapporo snow festival notes", "https://ind-sapporo.example/snow"),
      ],
    },
    {
      id: "dinners",
      name: "Weeknight dinners",
      pages: [
        page("Lemon garlic shrimp", "https://ind-shrimp.example/lemon"),
        page("Chickpea skillet", "https://ind-chickpea.example/skillet"),
        page("Mushroom barley bowl", "https://ind-barley.example/bowl"),
        page("Ginger scallion noodles", "https://ind-noodles.example/ginger"),
        page("Tomato egg stir fry", "https://ind-tomatoegg.example/stir"),
        page("Baked cod with herbs", "https://ind-cod.example/herbs"),
        page("White bean stew", "https://ind-beans.example/stew"),
      ],
    },
    {
      id: "side",
      name: "Side projects",
      pages: [
        page("React concurrent rendering", "https://ind-react1.example/concurrent"),
        page("React compiler notes", "https://ind-react2.example/compiler"),
        page("React server actions", "https://ind-react3.example/actions"),
        page("React form actions", "https://ind-react4.example/forms"),
        page("React memo pitfalls", "https://ind-react5.example/memo"),
        page("React suspense boundaries", "https://ind-react6.example/suspense"),
      ],
    },
    {
      id: "money",
      name: "Household money",
      pages: [
        page("Roth conversion ladder", "https://ind-roth.example/ladder"),
        page("Emergency fund targets", "https://ind-fund.example/targets"),
        page("Mortgage refinance math", "https://ind-mortgage.example/refi"),
        page("Tax withholding worksheet", "https://ind-tax.example/withholding"),
        page("Index fund expense ratios", "https://ind-index.example/expenses"),
        page("Retirement contribution calendar", "https://ind-retire.example/calendar"),
      ],
    },
    {
      id: "clinic",
      name: "Clinic notes",
      pages: [
        page("Sleep debt recovery", "https://ind-sleep.example/debt"),
        page("Allergy season plan", "https://ind-allergy.example/season"),
        page("Hydration during heat", "https://ind-hydrate.example/heat"),
        page("Desk posture routine", "https://ind-posture.example/desk"),
        page("Vitamin D in winter", "https://ind-vitd.example/winter"),
        page("Rest day recovery", "https://ind-rest.example/recovery"),
      ],
    },
    {
      id: "gifts",
      name: "Gift ideas",
      pages: [
        page("Wishlist for winter coats", "https://ind-coat.example/wish"),
        page("Headphone warranty terms", "https://ind-phones.example/warranty"),
        page("Refund window comparison", "https://ind-refund.example/window"),
        page("Deal alerts for cameras", "https://ind-camera.example/deals"),
        page("Return policy notes", "https://ind-return.example/policy"),
      ],
    },
    {
      id: "papers",
      name: "Morning papers",
      pages: [
        page("City council headline recap", "https://ind-council.example/recap"),
        page("Election briefing notes", "https://ind-elect.example/brief"),
        page("Overnight news digest", "https://ind-digest.example/night"),
        page("Headline corrections log", "https://ind-correct.example/log"),
        page("Weekly news briefing", "https://ind-weeknews.example/brief"),
      ],
    },
    {
      id: "team",
      name: "Team docs",
      pages: [
        page("Hiring loop scorecard", "https://ind-hire.example/score"),
        page("Onboarding checklist", "https://ind-onboard.example/check"),
        page("Roadmap review agenda", "https://ind-road.example/agenda"),
        page("Standup facilitation notes", "https://ind-stand.example/notes"),
        page("Quarterly planning offsite", "https://ind-offsite.example/plan"),
      ],
    },
    {
      id: "allotment",
      name: "Allotment",
      keywords: "compost mulch seedlings",
      pages: [
        page("Compost heap turning", "https://ind-compost.example/turn"),
        page("Mulch depth for beds", "https://ind-mulch.example/depth"),
        page("Seedling tray watering", "https://ind-seed.example/trays"),
        page("Tomato cage spacing", "https://ind-cage.example/space"),
        page("Slug control without pellets", "https://ind-slug.example/control"),
        page("Winter garlic planting", "https://ind-garlic.example/plant"),
      ],
    },
    {
      id: "ko-cook",
      name: "요리",
      pages: [
        page("김치찌개 끓이는 법", "https://ind-kimchi.example/jjigae"),
        page("된장찌개 레시피", "https://ind-doenjang.example/jjigae"),
        page("잡채 만드는 순서", "https://ind-japchae.example/order"),
        page("불고기 양념 비율", "https://ind-bulgogi.example/sauce"),
        page("계란찜 부드럽게", "https://ind-egg.example/steam"),
        page("미역국 재료 준비", "https://ind-seaweed.example/soup"),
      ],
    },
    {
      id: "ja-travel",
      name: "Travel",
      pages: [
        page("京都の寺社めぐり", "https://ind-ja-kyoto.example/tera"),
        page("大阪の商店街歩き", "https://ind-ja-osaka.example/shotengai"),
        page("奈良の鹿と公園", "https://ind-ja-nara.example/deer"),
        page("金沢の茶屋街", "https://ind-ja-kanazawa.example/chaya"),
        page("札幌の雪まつり", "https://ind-ja-sapporo.example/yuki"),
        page("福岡の屋台通り", "https://ind-ja-fukuoka.example/yatai"),
      ],
    },
    {
      id: "hi-health",
      name: "Health",
      pages: [
        page("नींद की दिनचर्या", "https://ind-hi-sleep.example/din"),
        page("घर पर व्यायाम योजना", "https://ind-hi-exercise.example/ghar"),
        page("गर्मी में पानी पीना", "https://ind-hi-water.example/garmi"),
        page("डेस्क पर सही बैठक", "https://ind-hi-desk.example/baithak"),
        page("सर्दी में विटामिन", "https://ind-hi-vit.example/sardi"),
      ],
    },
    {
      id: "ru-money",
      name: "Personal finance",
      pages: [
        page("Ипотека и первый взнос", "https://ind-ru-mort.example/vznos"),
        page("Пенсионные накопления", "https://ind-ru-pens.example/nakop"),
        page("Налоговый вычет", "https://ind-ru-tax.example/vychet"),
        page("Резервный фонд семьи", "https://ind-ru-fund.example/rezerv"),
        page("Индексные фонды кратко", "https://ind-ru-index.example/fond"),
      ],
    },
    {
      id: "ar-cook",
      name: "Cooking",
      pages: [
        page("وصفة الفول المدمس", "https://ind-ar-foul.example/foul"),
        page("خبز التنور المنزلي", "https://ind-ar-bread.example/khubz"),
        page("شوربة العدس اليومية", "https://ind-ar-lentil.example/shorba"),
        page("كبسة الدجاج البيتية", "https://ind-ar-kabsa.example/kabsa"),
        page("سلطة الخيار باللبن", "https://ind-ar-salad.example/khiyar"),
      ],
    },
    {
      id: "ko-travel",
      name: "Travel",
      pages: [
        page("서울 골목 산책", "https://ind-ko-seoul.example/golmok"),
        page("부산 해변 코스", "https://ind-ko-busan.example/beach"),
        page("제주 오름 목록", "https://ind-ko-jeju.example/oreum"),
        page("경주 유적 동선", "https://ind-ko-gyeongju.example/yujeok"),
        page("전주 한옥 거리", "https://ind-ko-jeonju.example/hanok"),
      ],
    },
    {
      id: "ambiguous",
      name: "Inbox",
      pages: [
        page("Session cookies explained", "https://ind-cookies.example/session", { abstain: true }),
        page("Train a classifier", "https://ind-ml.example/train", { abstain: true }),
        page("Visa gift card balance", "https://ind-visa.example/gift", { abstain: true }),
        page("Neighborhood watch meeting", "https://ind-watch.example/meet", { abstain: true }),
        page("Pain relief stretches", "https://ind-pain.example/stretch", { abstain: true }),
        page("Budget spreadsheet tips", "https://ind-sheet.example/budget", { abstain: true }),
        page("Stock photo lighting", "https://ind-photo.example/stock", { abstain: true }),
        page("Weekend playlist", "https://ind-music.example/weekend", { abstain: true }),
      ],
    },
  ],
};

export function materializeIndependent(library: IndependentLibrary = INDEPENDENT_LIBRARY): {
  folders: ManagerFolder[];
  bookmarks: ManagerBookmark[];
  abstainIds: Set<string>;
} {
  const folders = [
    ...INDEPENDENT_ROOTS,
    ...library.folders
      .filter((item) => item.id !== "ambiguous")
      .map((item) => folder(item.id, item.name)),
  ];
  const bookmarks: ManagerBookmark[] = [];
  const abstainIds = new Set<string>();
  let n = 0;
  for (const item of library.folders) {
    const parentId = item.id === "ambiguous" ? "inbox" : item.id;
    const parentName = item.id === "ambiguous" ? "Inbox" : item.name;
    for (const entry of item.pages) {
      n += 1;
      const id = `${library.name}-${n}`;
      if (entry.abstain) abstainIds.add(id);
      bookmarks.push({
        id,
        title: entry.title,
        url: entry.url,
        host: hostOf(entry.url),
        parentId,
        folderName: parentName,
        folderPath: `Other bookmarks / ${parentName}`,
        dateAdded: 1_710_000_000_000 + n * 86_400_000,
        ...(entry.tags ? { tags: entry.tags } : {}),
        ...(entry.note ? { note: entry.note } : {}),
        ...(entry.pageMeta ? { pageMeta: entry.pageMeta } : {}),
        ...(item.keywords ? { folderContext: item.keywords } : {}),
      });
    }
  }
  return { folders, bookmarks, abstainIds };
}

export function independentSize(library: IndependentLibrary = INDEPENDENT_LIBRARY): number {
  return library.folders.reduce((sum, item) => sum + item.pages.length, 0);
}
