import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { hostOf, type ManagerBookmark } from "../../lib/bookmarks/search";

export interface EvalFolder {
  id: string;
  name: string;
  keywords?: string;
  pages: { title: string; url: string; tags?: string[]; note?: string; pageMeta?: string }[];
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

/** Development library used while choosing weights. Not the reported holdout. */
export const TUNE_LIBRARY: EvalLibrary = {
  name: "tune",
  folders: [
    {
      id: "react",
      name: "React",
      pages: [
        { title: "Thinking in React", url: "https://react.dev/learn/thinking-in-react" },
        { title: "useEffect reference", url: "https://react.dev/reference/react/useEffect" },
        { title: "JSX in depth", url: "https://legacy.reactjs.org/docs/jsx-in-depth.html" },
        { title: "Redux style guide", url: "https://redux.js.org/style-guide/" },
      ],
    },
    {
      id: "css",
      name: "CSS",
      pages: [
        {
          title: "CSS grid layout",
          url: "https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout",
        },
        {
          title: "A complete guide to flexbox",
          url: "https://css-tricks.com/snippets/css/a-guide-to-flexbox/",
        },
        { title: "Cascade layers", url: "https://developer.mozilla.org/en-US/docs/Web/CSS/@layer" },
      ],
    },
    {
      id: "cook",
      name: "Cooking",
      pages: [
        { title: "Weeknight tomato pasta", url: "https://www.seriouseats.com/tomato-pasta" },
        { title: "Sourdough starter notes", url: "https://www.kingarthurbaking.com/sourdough" },
        { title: "Roast chicken", url: "https://www.bonappetit.com/recipe/roast-chicken" },
      ],
    },
  ],
};

/** Held-out library. Reported accuracy is measured only on this set. */
export const HOLDOUT_LIBRARY: EvalLibrary = {
  name: "holdout",
  folders: [
    {
      id: "k8s",
      name: "Kubernetes",
      keywords: "cluster orchestration",
      pages: [
        {
          title: "Deployments",
          url: "https://kubernetes.io/docs/concepts/workloads/controllers/deployment/",
        },
        {
          title: "Services",
          url: "https://kubernetes.io/docs/concepts/services-networking/service/",
        },
        {
          title: "kubectl cheat sheet",
          url: "https://kubernetes.io/docs/reference/kubectl/cheatsheet/",
        },
        {
          title: "Pod lifecycle",
          url: "https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/",
        },
      ],
    },
    {
      id: "travel",
      name: "Travel",
      pages: [
        { title: "Kyoto in spring", url: "https://www.japan-guide.com/e/e2158.html" },
        { title: "Rail pass guide", url: "https://www.japan-guide.com/e/e2361.html" },
        { title: "Lisbon neighborhoods", url: "https://www.lonelyplanet.com/portugal/lisbon" },
        { title: "Packing list", url: "https://www.ricksteves.com/travel-tips/packing" },
      ],
    },
    {
      id: "pottery",
      name: "陶芸",
      pages: [
        { title: "陶芸の始め方", url: "https://example-pottery.test/hajime" },
        { title: "釉薬の種類", url: "https://example-pottery.test/glaze" },
        { title: "ろくろの基本", url: "https://example-pottery.test/wheel" },
      ],
    },
    {
      id: "ml",
      name: "Machine learning",
      keywords: "pytorch training",
      pages: [
        {
          title: "Tensor basics",
          url: "https://pytorch.org/tutorials/beginner/basics/tensorqs_tutorial.html",
        },
        {
          title: "Autograd",
          url: "https://pytorch.org/tutorials/beginner/basics/autogradqs_tutorial.html",
        },
        { title: "Neural nets from scratch", url: "https://karpathy.github.io/neuralnets/" },
        {
          title: "Training notes",
          url: "https://course-notes.test/ml/week3",
          tags: ["pytorch", "training"],
          note: "Gradient descent and batch size",
        },
      ],
    },
    {
      id: "garden",
      name: "Garden",
      pages: [
        { title: "Tomato pruning", url: "https://extension.umn.edu/vegetables/growing-tomatoes" },
        { title: "Compost basics", url: "https://www.epa.gov/recycle/composting-home" },
        { title: "Herb garden layout", url: "https://garden.example/herbs" },
      ],
    },
    {
      id: "finance",
      name: "Personal finance",
      pages: [
        { title: "Index funds explained", url: "https://www.bogleheads.org/wiki/Index_fund" },
        { title: "Emergency fund", url: "https://www.investor.gov/emergency-fund" },
        { title: "Tax brackets", url: "https://www.irs.gov/filing/federal-income-tax-rates" },
      ],
    },
  ],
};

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
    for (const page of item.pages) {
      n += 1;
      bookmarks.push({
        id: `${library.name}-${n}`,
        title: page.title,
        url: page.url,
        host: hostOf(page.url),
        parentId: item.id,
        folderName: item.name,
        folderPath: `Other bookmarks / ${item.name}`,
        dateAdded: 1_700_000_000_000 + n * 86_400_000,
        ...(page.tags ? { tags: page.tags } : {}),
        ...(page.note ? { note: page.note } : {}),
        ...(page.pageMeta ? { pageMeta: page.pageMeta } : {}),
        ...(item.keywords ? { folderContext: item.keywords } : {}),
      });
    }
  }
  return { folders, bookmarks, contexts };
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
