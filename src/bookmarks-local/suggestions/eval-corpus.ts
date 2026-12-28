import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { hostOf, type ManagerBookmark } from "../../lib/bookmarks/search";

/** Present only in evaluation fixtures. The store package must not contain it. */
export const EVAL_FIXTURE_MARK = "foldsby-eval-fixture-do-not-ship";

export interface EvalPage {
  title: string;
  url: string;
  tags?: string[];
  note?: string;
  pageMeta?: string;
}

export interface EvalFolder {
  id: string;
  name: string;
  keywords?: string;
  pages: EvalPage[];
}

export interface EvalLibrary {
  name: string;
  folders: EvalFolder[];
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

export const EVAL_ROOTS: ManagerFolder[] = [
  folder("other", "Other bookmarks", { parentId: "0", path: "Other bookmarks", depth: 0 }),
  folder("inbox", "Inbox"),
];

const page = (
  title: string,
  url: string,
  extra: Omit<EvalPage, "title" | "url"> = {},
): EvalPage => ({
  title,
  url,
  ...extra,
});

/** Hosts that stay shared so the evaluation still covers same-site filing. */
const CLUSTER_HOSTS = new Set([
  "react.dev",
  "legacy.reactjs.org",
  "redux.js.org",
  "kubernetes.io",
  "www.japan-guide.com",
  "docs.python.org",
  "vuejs.org",
  "example-pottery.test",
]);

function slug(value: string): string {
  return (
    value
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "page"
  );
}

/** Most pages get their own host. A realistic library is not one site per folder. */
function diversify(library: EvalLibrary): EvalLibrary {
  let n = 0;
  return {
    ...library,
    folders: library.folders.map((item) => ({
      ...item,
      pages: item.pages.map((entry) => {
        const host = hostOf(entry.url);
        if (CLUSTER_HOSTS.has(host)) return entry;
        n += 1;
        return { ...entry, url: `https://n${n}.example/${slug(entry.title)}` };
      }),
    })),
  };
}

/** Development library used while choosing weights. Not the reported holdout. */
const TUNE_SOURCE: EvalLibrary = {
  name: "tune",
  folders: [
    {
      id: "travel",
      name: "Travel",
      keywords: "itinerary flights hotels",
      pages: [
        page("Kyoto in spring", "https://www.japan-guide.com/e/e2158.html"),
        page("Japan rail pass guide", "https://www.japan-guide.com/e/e2361.html"),
        page("Lisbon neighborhoods", "https://www.lonelyplanet.com/portugal/lisbon"),
        page("Packing list for two weeks", "https://www.ricksteves.com/travel-tips/packing"),
        page("Reykjavik weekend itinerary", "https://guidetoiceland.is/reykjavik"),
        page("Train tickets across Italy", "https://www.trenitalia.com/en/tickets"),
        page("Visa requirements for Vietnam", "https://evisa.example/vietnam"),
        page("Budget hotels in Porto", "https://stay.example/porto-hotels"),
        page("Hiking the Cinque Terre", "https://trails.example/cinque-terre"),
        page("Airport transfer in Bangkok", "https://transit.example/bkk"),
        page("Best months to visit Iceland", "https://weather.example/iceland"),
        page("Carry-on rules for long flights", "https://airline.example/carry-on"),
        page("Osaka street food walk", "https://www.japan-guide.com/e/e2157.html"),
        page("Night trains in Europe", "https://rail.example/night-trains"),
        page("Travel insurance comparison", "https://cover.example/trip"),
        page("Day trip from Barcelona", "https://www.lonelyplanet.com/spain/barcelona"),
      ],
    },
    {
      id: "cook",
      name: "Cooking",
      keywords: "recipes baking",
      pages: [
        page("Weeknight tomato pasta", "https://www.seriouseats.com/tomato-pasta"),
        page("Sourdough starter notes", "https://www.kingarthurbaking.com/sourdough"),
        page("Roast chicken", "https://www.bonappetit.com/recipe/roast-chicken"),
        page("Miso soup basics", "https://recipes.example/miso"),
        page("Knife skills for vegetables", "https://kitchen.example/knife-skills"),
        page("Sheet pan salmon", "https://www.seriouseats.com/sheet-pan-salmon"),
        page("Chocolate chip cookies", "https://www.kingarthurbaking.com/cookies"),
        page("Homemade vegetable stock", "https://recipes.example/stock"),
        page("Cast iron seasoning", "https://kitchen.example/cast-iron"),
        page("Thai green curry", "https://recipes.example/green-curry"),
        page("No-knead bread", "https://www.kingarthurbaking.com/no-knead"),
        page("Risotto without stirring myths", "https://www.seriouseats.com/risotto"),
        page("Pickled red onions", "https://recipes.example/pickled-onions"),
        page("Weeknight lentil stew", "https://recipes.example/lentil-stew"),
        page("How to poach eggs", "https://kitchen.example/poach-eggs"),
        page("Seasonal apple tart", "https://www.bonappetit.com/recipe/apple-tart"),
      ],
    },
    {
      id: "finance",
      name: "Personal finance",
      keywords: "budget savings investing",
      pages: [
        page("Index funds explained", "https://www.bogleheads.org/wiki/Index_fund"),
        page("Emergency fund", "https://www.investor.gov/emergency-fund"),
        page("Tax brackets", "https://www.irs.gov/filing/federal-income-tax-rates"),
        page("High yield savings accounts", "https://money.example/hysa"),
        page("How mortgages work", "https://money.example/mortgage"),
        page("Retirement contribution limits", "https://www.irs.gov/retirement-plans"),
        page("Credit score factors", "https://money.example/credit-score"),
        page("Bond ladder basics", "https://www.investor.gov/bonds"),
        page("Monthly budget template", "https://money.example/budget"),
        page("Roth versus traditional IRA", "https://www.bogleheads.org/wiki/Roth"),
        page("Paying off credit cards", "https://money.example/debt"),
        page("Insurance deductibles", "https://money.example/deductible"),
        page("College savings plans", "https://www.investor.gov/529"),
        page("Inflation and cash", "https://money.example/inflation"),
        page("Dividend reinvestment", "https://www.bogleheads.org/wiki/Dividends"),
      ],
    },
    {
      id: "health",
      name: "Health",
      keywords: "sleep exercise nutrition",
      pages: [
        page("Sleep schedule for shift work", "https://health.example/sleep"),
        page("Beginner strength training", "https://fitness.example/strength"),
        page("Blood pressure readings", "https://health.example/blood-pressure"),
        page("Meal prep for busy weeks", "https://nutrition.example/meal-prep"),
        page("Stretching after running", "https://fitness.example/stretch"),
        page("Allergy season checklist", "https://health.example/allergies"),
        page("Hydration during heat", "https://health.example/hydration"),
        page("Walking meetings", "https://fitness.example/walking"),
        page("Vitamin D in winter", "https://nutrition.example/vitamin-d"),
        page("Desk posture checklist", "https://health.example/posture"),
        page("Rest days and recovery", "https://fitness.example/recovery"),
        page("Reading a nutrition label", "https://nutrition.example/labels"),
        page("Flu shot timing", "https://health.example/flu"),
        page("Knee-friendly workouts", "https://fitness.example/knees"),
        page("Caffeine and sleep", "https://health.example/caffeine"),
      ],
    },
    {
      id: "shop",
      name: "Shopping",
      keywords: "deals reviews wishlist",
      pages: [
        page("Winter coat reviews", "https://reviews.example/coats"),
        page("Laptop buying guide", "https://reviews.example/laptops"),
        page("Price history for headphones", "https://deals.example/headphones"),
        page("Return policy comparison", "https://shop.example/returns"),
        page("Best grocery delivery", "https://shop.example/grocery"),
        page("Running shoe finder", "https://reviews.example/shoes"),
        page("Mattress trial periods", "https://reviews.example/mattress"),
        page("Kitchen knife set", "https://shop.example/knives"),
        page("Black Friday calendar", "https://deals.example/calendar"),
        page("Refurbished phone checklist", "https://shop.example/phones"),
        page("Office chair comparison", "https://reviews.example/chairs"),
        page("Reusable bottle reviews", "https://reviews.example/bottles"),
        page("Warranty versus insurance", "https://shop.example/warranty"),
        page("Kids rain jacket", "https://shop.example/rain-jacket"),
        page("Coffee grinder deals", "https://deals.example/grinder"),
      ],
    },
    {
      id: "news",
      name: "News",
      keywords: "headlines reporting briefing",
      pages: [
        page("Morning briefing", "https://news.example/briefing"),
        page("City council vote", "https://local.example/council"),
        page("Climate summit notes", "https://news.example/climate"),
        page("Election results map", "https://news.example/elections"),
        page("Market open summary", "https://markets.example/open"),
        page("Science weekly", "https://news.example/science"),
        page("Transit strike update", "https://local.example/transit"),
        page("Foreign desk roundup", "https://news.example/world"),
        page("Fact check of the week", "https://news.example/fact-check"),
        page("Housing starts report", "https://markets.example/housing"),
        page("Storm track update", "https://local.example/storm"),
        page("Culture newsletter", "https://news.example/culture"),
        page("Court ruling explained", "https://news.example/court"),
        page("Energy prices this month", "https://markets.example/energy"),
        page("Weekend long reads", "https://news.example/longreads"),
      ],
    },
    {
      id: "work",
      name: "Work",
      keywords: "meetings planning hiring",
      pages: [
        page("Weekly planning template", "https://work.example/planning"),
        page("Interview scorecard", "https://hiring.example/scorecard"),
        page("One-on-one agenda", "https://work.example/one-on-one"),
        page("Incident review notes", "https://work.example/incident"),
        page("Remote standup format", "https://work.example/standup"),
        page("Offer letter checklist", "https://hiring.example/offer"),
        page("Quarterly goals draft", "https://work.example/goals"),
        page("Vendor comparison sheet", "https://work.example/vendors"),
        page("Onboarding first week", "https://hiring.example/onboarding"),
        page("Status report outline", "https://work.example/status"),
        page("Meeting notes archive", "https://work.example/notes"),
        page("Performance review prompts", "https://hiring.example/review"),
        page("Roadmap assumptions", "https://work.example/roadmap"),
        page("Calendar focus blocks", "https://work.example/focus"),
        page("Handoff checklist", "https://work.example/handoff"),
      ],
    },
    {
      id: "react",
      name: "React",
      pages: [
        page("Thinking in React", "https://react.dev/learn/thinking-in-react"),
        page("useEffect reference", "https://react.dev/reference/react/useEffect"),
        page("JSX in depth", "https://legacy.reactjs.org/docs/jsx-in-depth.html"),
        page("Redux style guide", "https://redux.js.org/style-guide/"),
        page("React server components", "https://react.dev/reference/rsc/server-components"),
        page("Keys in lists", "https://react.dev/learn/rendering-lists"),
        page(
          "Context without rerenders",
          "https://react.dev/learn/passing-data-deeply-with-context",
        ),
        page("Testing React forms", "https://testing.example/react-forms"),
        page("Suspense boundaries", "https://react.dev/reference/react/Suspense"),
        page("Custom hooks patterns", "https://react.dev/learn/reusing-logic-with-custom-hooks"),
      ],
    },
    {
      id: "k8s",
      name: "Kubernetes",
      keywords: "cluster orchestration",
      pages: [
        page(
          "Deployments",
          "https://kubernetes.io/docs/concepts/workloads/controllers/deployment/",
        ),
        page("Services", "https://kubernetes.io/docs/concepts/services-networking/service/"),
        page("kubectl cheat sheet", "https://kubernetes.io/docs/reference/kubectl/cheatsheet/"),
        page("Pod lifecycle", "https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/"),
        page("ConfigMaps", "https://kubernetes.io/docs/concepts/configuration/configmap/"),
        page(
          "Ingress controllers",
          "https://kubernetes.io/docs/concepts/services-networking/ingress/",
        ),
        page(
          "Horizontal pod autoscaling",
          "https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/",
        ),
        page("Helm chart layout", "https://helm.sh/docs/topics/charts/"),
        page(
          "Cluster upgrades",
          "https://kubernetes.io/docs/tasks/administer-cluster/cluster-upgrade/",
        ),
        page(
          "Network policies",
          "https://kubernetes.io/docs/concepts/services-networking/network-policies/",
        ),
      ],
    },
    {
      id: "garden",
      name: "Garden",
      pages: [
        page("Tomato pruning", "https://extension.umn.edu/vegetables/growing-tomatoes"),
        page("Compost basics", "https://www.epa.gov/recycle/composting-home"),
        page("Herb garden layout", "https://garden.example/herbs"),
        page("Raised bed soil mix", "https://garden.example/soil"),
        page("When to plant garlic", "https://garden.example/garlic"),
        page("Drip irrigation setup", "https://garden.example/drip"),
        page("Companion planting chart", "https://garden.example/companions"),
        page("Saving tomato seeds", "https://garden.example/seeds"),
        page("Frost dates for spring", "https://garden.example/frost"),
        page("Container peppers", "https://garden.example/peppers"),
      ],
    },
    {
      id: "de-cook",
      name: "Kochen",
      keywords: "rezept küche backen",
      pages: [
        page("Kartoffelsuppe Rezept", "https://kochen.example/kartoffelsuppe"),
        page("Sauerteig ansetzen", "https://kochen.example/sauerteig"),
        page("Apfelkuchen vom Blech", "https://kochen.example/apfelkuchen"),
        page("Gemüsebrühe selber machen", "https://kochen.example/bruehe"),
        page("Schnitzel panieren", "https://kochen.example/schnitzel"),
        page("Rote Bete einkochen", "https://kochen.example/rote-bete"),
        page("Spätzle Grundrezept", "https://kochen.example/spaetzle"),
        page("Ofengemüse mit Kräutern", "https://kochen.example/ofengemuese"),
      ],
    },
    {
      id: "ja-travel",
      name: "旅行",
      pages: [
        page("京都の桜の見頃", "https://travel.example/kyoto-sakura"),
        page("新幹線の予約方法", "https://travel.example/shinkansen"),
        page("温泉旅館の選び方", "https://travel.example/onsen"),
        page("大阪の食べ歩き", "https://travel.example/osaka-food"),
        page("北海道の冬の服装", "https://travel.example/hokkaido"),
        page("奈良の日帰り", "https://travel.example/nara"),
        page("空港からのアクセス", "https://travel.example/airport"),
        page("旅館の予約の注意", "https://travel.example/ryokan"),
      ],
    },
  ],
};

/** Held-out library. Reported accuracy is measured only on this set. */
const HOLDOUT_SOURCE: EvalLibrary = {
  name: "holdout",
  folders: [
    {
      id: "viaje",
      name: "Viajes",
      keywords: "itinerario vuelos hoteles",
      pages: [
        page("Qué ver en Sevilla", "https://guia.example/sevilla"),
        page("Billetes de tren AVE", "https://rail.example/ave"),
        page("Lista de equipaje de mano", "https://guia.example/equipaje"),
        page("Hoteles cerca de la Alhambra", "https://stay.example/granada"),
        page("Ruta por la costa de Asturias", "https://guia.example/asturias"),
        page("Seguro de viaje familiar", "https://cover.example/familia"),
        page("Mejor época para Canarias", "https://weather.example/canarias"),
        page("Traslado desde el aeropuerto de Madrid", "https://transit.example/mad"),
        page("Pueblos blancos en coche", "https://guia.example/pueblos"),
        page("Visado para Marruecos", "https://evisa.example/marruecos"),
        page("Camino de Santiago etapas", "https://guia.example/camino"),
        page("Mercados de Valencia", "https://guia.example/valencia"),
      ],
    },
    {
      id: "cuisine",
      name: "Cuisine",
      keywords: "recettes cuisine",
      pages: [
        page("Tarte aux pommes facile", "https://cuisine.example/tarte"),
        page("Bouillon de légumes maison", "https://cuisine.example/bouillon"),
        page("Pain sans pétrissage", "https://cuisine.example/pain"),
        page("Poulet rôti du dimanche", "https://cuisine.example/poulet"),
        page("Soupe miso rapide", "https://cuisine.example/miso"),
        page("Confiture de fraises", "https://cuisine.example/confiture"),
        page("Risotto aux champignons", "https://cuisine.example/risotto"),
        page("Oignons rouges marinés", "https://cuisine.example/oignons"),
        page("Gratin dauphinois", "https://cuisine.example/gratin"),
        page("Crêpes de sarrasin", "https://cuisine.example/crepes"),
        page("Salade de lentilles", "https://cuisine.example/lentilles"),
        page("Beurre maître d’hôtel", "https://cuisine.example/beurre"),
      ],
    },
    {
      id: "geld",
      name: "Finanzen",
      keywords: "sparen konto steuer zinsen",
      pages: [
        page("Notgroschen aufbauen", "https://geld.example/notgroschen"),
        page("ETF Sparplan starten", "https://geld.example/etf"),
        page("Girokonto Vergleich", "https://geld.example/girokonto"),
        page("Baufinanzierung Grundlagen", "https://geld.example/baufi"),
        page("Steuererklärung Fristen", "https://geld.example/steuer"),
        page("Tagesgeld Zinsen", "https://geld.example/tagesgeld"),
        page("Altersvorsorge Überblick", "https://geld.example/rente"),
        page("Kreditkarte Gebühren", "https://geld.example/kreditkarte"),
        page("Haushaltsbuch Vorlage", "https://geld.example/haushalt"),
        page("Inflation und Bargeld", "https://geld.example/inflation"),
        page("Dividenden reinvestieren", "https://geld.example/dividenden"),
        page("Versicherung Selbstbeteiligung", "https://geld.example/selbstbeteiligung"),
      ],
    },
    {
      id: "sante",
      name: "Santé",
      keywords: "sommeil santé nutrition",
      pages: [
        page("Sommeil et travail posté", "https://sante.example/sommeil"),
        page("Renforcement débutant", "https://sport.example/renfo"),
        page("Tension artérielle à la maison", "https://sante.example/tension"),
        page("Batch cooking de la semaine", "https://nutrition.example/batch"),
        page("Étirements après la course", "https://sport.example/etirements"),
        page("Allergies de printemps", "https://sante.example/allergies"),
        page("Hydratation par forte chaleur", "https://sante.example/hydratation"),
        page("Vitamine D en hiver", "https://nutrition.example/vitamine-d"),
        page("Posture au bureau", "https://sante.example/posture"),
        page("Jours de récupération", "https://sport.example/recup"),
        page("Lire une étiquette nutritionnelle", "https://nutrition.example/etiquette"),
        page("Café et sommeil", "https://sante.example/cafe"),
      ],
    },
    {
      id: "compras",
      name: "Compras",
      pages: [
        page("Comparativa de abrigos", "https://tienda.example/abrigos"),
        page("Guía para comprar portátil", "https://tienda.example/portatil"),
        page("Historial de precios de auriculares", "https://ofertas.example/auriculares"),
        page("Política de devoluciones", "https://tienda.example/devoluciones"),
        page("Zapatillas para correr", "https://tienda.example/zapatillas"),
        page("Periodo de prueba del colchón", "https://tienda.example/colchon"),
        page("Silla de oficina", "https://tienda.example/silla"),
        page("Móvil reacondicionado", "https://tienda.example/movil"),
        page("Calendario de rebajas", "https://ofertas.example/rebajas"),
        page("Garantía del electrodoméstico", "https://tienda.example/garantia"),
        page("Cafetera en oferta", "https://ofertas.example/cafetera"),
        page("Chubasquero infantil", "https://tienda.example/chubasquero"),
      ],
    },
    {
      id: "news-fr",
      name: "Actualités",
      pages: [
        page("Briefing du matin", "https://actu.example/briefing"),
        page("Vote du conseil municipal", "https://local.example/conseil"),
        page("Sommet climat", "https://actu.example/climat"),
        page("Résultats des élections", "https://actu.example/elections"),
        page("Ouverture des marchés", "https://marches.example/ouverture"),
        page("Hebdo science", "https://actu.example/science"),
        page("Grève des transports", "https://local.example/greve"),
        page("Revue de presse étrangère", "https://actu.example/monde"),
        page("Vérification des faits", "https://actu.example/factcheck"),
        page("Prix de l’énergie", "https://marches.example/energie"),
        page("Alerte tempête", "https://local.example/tempete"),
        page("Longs formats du week-end", "https://actu.example/longs"),
      ],
    },
    {
      id: "arbeit",
      name: "Arbeit",
      pages: [
        page("Wochenplanung Vorlage", "https://arbeit.example/planung"),
        page("Interview Bewertungsbogen", "https://job.example/interview"),
        page("Agenda für das Einzelgespräch", "https://arbeit.example/einzel"),
        page("Nachbereitung eines Vorfalls", "https://arbeit.example/vorfall"),
        page("Remote Standup Format", "https://arbeit.example/standup"),
        page("Checkliste zum Angebot", "https://job.example/angebot"),
        page("Quartalsziele Entwurf", "https://arbeit.example/ziele"),
        page("Einarbeitung erste Woche", "https://job.example/einarbeitung"),
        page("Statusbericht Gliederung", "https://arbeit.example/status"),
        page("Übergabe Checkliste", "https://arbeit.example/uebergabe"),
        page("Fokuszeiten im Kalender", "https://arbeit.example/fokus"),
        page("Leistungsgespräch Fragen", "https://job.example/gespraech"),
      ],
    },
    {
      id: "python",
      name: "Python",
      pages: [
        page("Virtual environments", "https://docs.python.org/3/tutorial/venv.html"),
        page("Dataclasses", "https://docs.python.org/3/library/dataclasses.html"),
        page("Asyncio tasks", "https://docs.python.org/3/library/asyncio-task.html"),
        page(
          "Packaging with pyproject",
          "https://packaging.python.org/en/latest/tutorials/packaging-projects/",
        ),
        page("Type hints overview", "https://docs.python.org/3/library/typing.html"),
        page("pytest fixtures", "https://docs.pytest.org/en/stable/how-to/fixtures.html"),
        page("Reading CSV files", "https://docs.python.org/3/library/csv.html"),
        page("pathlib recipes", "https://docs.python.org/3/library/pathlib.html"),
        page("Logging cookbook", "https://docs.python.org/3/howto/logging-cookbook.html"),
        page("Virtualenv versus venv", "https://python.example/venv"),
      ],
    },
    {
      id: "vue",
      name: "Vue",
      pages: [
        page("Composition API", "https://vuejs.org/guide/extras/composition-api-faq.html"),
        page(
          "Reactivity fundamentals",
          "https://vuejs.org/guide/essentials/reactivity-fundamentals.html",
        ),
        page("Single file components", "https://vuejs.org/guide/scaling-up/sfc.html"),
        page("Pinia stores", "https://pinia.vuejs.org/core-concepts/"),
        page("Vue router basics", "https://router.vuejs.org/guide/"),
        page("Template refs", "https://vuejs.org/guide/essentials/template-refs.html"),
        page("Watchers", "https://vuejs.org/guide/essentials/watchers.html"),
        page("Nuxt data fetching", "https://nuxt.com/docs/getting-started/data-fetching"),
      ],
    },
    {
      id: "zh-cook",
      name: "烹饪",
      pages: [
        page("番茄炒蛋做法", "https://cook.example/tomato-egg"),
        page("红烧肉步骤", "https://cook.example/hongshao"),
        page("饺子馅怎么调", "https://cook.example/jiaozi"),
        page("清蒸鱼火候", "https://cook.example/steamed-fish"),
        page("家常豆腐", "https://cook.example/tofu"),
        page("葱油拌面", "https://cook.example/noodles"),
        page("蛋炒饭要点", "https://cook.example/fried-rice"),
        page("冬瓜汤", "https://cook.example/soup"),
      ],
    },
    {
      id: "pottery",
      name: "陶芸",
      pages: [
        page("陶芸の始め方", "https://example-pottery.test/hajime"),
        page("釉薬の種類", "https://example-pottery.test/glaze"),
        page("ろくろの基本", "https://example-pottery.test/wheel"),
        page("粘土の保管", "https://example-pottery.test/clay"),
        page("窯の温度管理", "https://example-pottery.test/kiln"),
        page("手びねりの器", "https://example-pottery.test/hand"),
        page("釉薬の重ね塗り", "https://example-pottery.test/layers"),
        page("乾燥とひび割れ", "https://example-pottery.test/drying"),
      ],
    },
    {
      id: "hi-health",
      name: "स्वास्थ्य",
      pages: [
        page("नींद का समय", "https://swasthya.example/neend"),
        page("घर पर व्यायाम", "https://swasthya.example/vyayam"),
        page("रक्तचाप कैसे मापें", "https://swasthya.example/bp"),
        page("गर्मी में पानी", "https://swasthya.example/pani"),
        page("सुबह की सैर", "https://swasthya.example/sair"),
        page("पोषण लेबल पढ़ना", "https://swasthya.example/poshan"),
        page("डेस्क पर बैठने का तरीका", "https://swasthya.example/baithak"),
        page("आराम के दिन", "https://swasthya.example/aaram"),
      ],
    },
    {
      id: "ru-travel",
      name: "Путешествия",
      pages: [
        page("Маршрут по Петербургу", "https://puteshestvie.example/spb"),
        page("Билеты на поезд", "https://puteshestvie.example/poezd"),
        page("Что взять в ручную кладь", "https://puteshestvie.example/bagazh"),
        page("Отели у моря", "https://puteshestvie.example/more"),
        page("Виза и сроки", "https://puteshestvie.example/viza"),
        page("Зимняя одежда для поездки", "https://puteshestvie.example/zima"),
        page("Трансфер из аэропорта", "https://puteshestvie.example/transfer"),
        page("Прогулка по Казани", "https://puteshestvie.example/kazan"),
      ],
    },
    {
      id: "ar-cook",
      name: "طبخ",
      pages: [
        page("وصفة العدس", "https://tabkh.example/adas"),
        page("خبز منزلي", "https://tabkh.example/khubz"),
        page("شوربة الخضار", "https://tabkh.example/shorba"),
        page("أرز بالخلطة", "https://tabkh.example/ruz"),
        page("سلطة الحمص", "https://tabkh.example/hummus"),
        page("دجاج مشوي", "https://tabkh.example/dajaj"),
        page("مربى المشمش", "https://tabkh.example/murabba"),
        page("معكرونة بالطماطم", "https://tabkh.example/makarona"),
      ],
    },
  ],
};

export const TUNE_LIBRARY: EvalLibrary = diversify(TUNE_SOURCE);
export const HOLDOUT_LIBRARY: EvalLibrary = diversify(HOLDOUT_SOURCE);

export function materialize(library: EvalLibrary): {
  folders: ManagerFolder[];
  bookmarks: ManagerBookmark[];
  contexts: Map<string, string>;
} {
  const folders = [...EVAL_ROOTS, ...library.folders.map((item) => folder(item.id, item.name))];
  const bookmarks: ManagerBookmark[] = [];
  const contexts = new Map<string, string>();
  let n = 0;
  for (const item of library.folders) {
    if (item.keywords) contexts.set(item.id, item.keywords);
    for (const entry of item.pages) {
      n += 1;
      bookmarks.push({
        id: `${library.name}-${n}`,
        title: entry.title,
        url: entry.url,
        host: hostOf(entry.url),
        parentId: item.id,
        folderName: item.name,
        folderPath: `Other bookmarks / ${item.name}`,
        dateAdded: 1_700_000_000_000 + n * 86_400_000,
        ...(entry.tags ? { tags: entry.tags } : {}),
        ...(entry.note ? { note: entry.note } : {}),
        ...(entry.pageMeta ? { pageMeta: entry.pageMeta } : {}),
        ...(item.keywords ? { folderContext: item.keywords } : {}),
      });
    }
  }
  return { folders, bookmarks, contexts };
}

export function librarySize(library: EvalLibrary): number {
  return library.folders.reduce((sum, item) => sum + item.pages.length, 0);
}

export function largeLibrary(size = 6000): {
  folders: ManagerFolder[];
  bookmarks: ManagerBookmark[];
} {
  const folders = [...EVAL_ROOTS];
  const bookmarks: ManagerBookmark[] = [];
  const subjects = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel"];
  for (let i = 0; i < 40; i++) {
    folders.push(folder(`f${i}`, `Folder ${i} ${subjects[i % subjects.length]}`));
  }
  for (let i = 0; i < size; i++) {
    const folderIndex = i % 40;
    const subject = subjects[folderIndex % subjects.length]!;
    const host = `${subject}-${folderIndex}.example`;
    bookmarks.push({
      id: `b${i}`,
      title: `${subject} notes ${i}`,
      url: `https://${host}/item/${i}`,
      host,
      parentId: `f${folderIndex}`,
      folderName: `Folder ${folderIndex} ${subject}`,
      folderPath: `Other bookmarks / Folder ${folderIndex} ${subject}`,
      dateAdded: 1_700_000_000_000 + i,
    });
  }
  return { folders, bookmarks };
}
