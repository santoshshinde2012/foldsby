import { describe, expect, it } from "vitest";
import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { hostOf, type ManagerBookmark } from "../../lib/bookmarks/search";
import { rankFolders, suggestFolder } from "./rank";
import { everydayTopic, titleScript } from "./topics";

function folder(id: string, name: string): ManagerFolder {
  return {
    id,
    name,
    parentId: "other",
    path: `Other bookmarks / ${name}`,
    depth: 1,
    count: 0,
    totalCount: 0,
  };
}

const inbox = folder("inbox", "Inbox");
const travel = folder("travel", "Travel");
const finance = folder("finance", "Personal finance");
const cooking = folder("cook", "Cooking");
const folders = [
  {
    id: "other",
    name: "Other bookmarks",
    parentId: "0",
    path: "Other bookmarks",
    depth: 0,
    count: 0,
    totalCount: 0,
  },
  inbox,
  travel,
  finance,
  cooking,
];

function page(id: string, parent: ManagerFolder, title: string, url: string): ManagerBookmark {
  return {
    id,
    title,
    url,
    host: hostOf(url),
    parentId: parent.id,
    folderName: parent.name,
    folderPath: parent.path,
    dateAdded: 1,
  };
}

describe("folder ranking context", () => {
  it("abstains on a cold library with no folder name or topic match", () => {
    const probe = page("new", inbox, "Untitled sketch", "https://sketch.example/one");
    expect(suggestFolder(probe, { folders, bookmarks: [probe] }, [])).toBeNull();
  });

  it("does not file a budget hotel page into personal finance", () => {
    const bookmarks = [
      page("t1", travel, "Lisbon hotels", "https://stay.example/lisbon"),
      page("t2", travel, "Porto itinerary", "https://guide.example/porto"),
      page("f1", finance, "Monthly budget", "https://money.example/budget"),
      page("f2", finance, "Emergency savings", "https://money.example/savings"),
    ];
    const probe = page("new", inbox, "Budget hotels in Porto", "https://trip.example/porto-hotels");
    expect(
      suggestFolder(probe, { folders, bookmarks: [...bookmarks, probe] }, [])?.destination.id,
    ).toBe("travel");
  });

  it("does not treat a rail pass as Ruby on Rails", () => {
    expect(everydayTopic(["japan", "rail", "pas"])).toBe("Travel");
    const bookmarks = [
      page("t1", travel, "Japan rail guide", "https://rail.example/japan"),
      page("t2", travel, "Night trains", "https://rail.example/night"),
    ];
    const probe = page("new", inbox, "Japan rail pass", "https://tickets.example/pass");
    const suggestion = suggestFolder(probe, { folders, bookmarks: [...bookmarks, probe] }, []);
    expect(suggestion?.destination.id).toBe("travel");
  });

  it("keeps a low-confidence tie silent", () => {
    const other = folder("other-cook", "Weeknight cooking");
    const bookmarks = [
      page("a", cooking, "Tomato pasta", "https://a.example/pasta"),
      page("b", other, "Tomato soup", "https://b.example/soup"),
    ];
    const probe = page("new", inbox, "Tomato", "https://c.example/tomato");
    const ranked = rankFolders(
      probe,
      { folders: [...folders, other], bookmarks: [...bookmarks, probe] },
      [],
    );
    const suggestion = suggestFolder(
      probe,
      { folders: [...folders, other], bookmarks: [...bookmarks, probe] },
      [],
    );
    if (ranked[0] && ranked[1] && ranked[0].score - ranked[1].score < 0.35) {
      expect(suggestion).toBeNull();
    }
  });

  it("abstains when two folders support the same topic equally", () => {
    const japanese = folder("jp", "旅行");
    const bookmarks = [
      page("e1", travel, "Lisbon hotels", "https://stay.example/lisbon"),
      page("e2", travel, "Porto itinerary", "https://guide.example/porto"),
      page("j1", japanese, "新幹線の予約", "https://one.example/kyoto"),
      page("j2", japanese, "新幹線と温泉旅館", "https://two.example/onsen"),
    ];
    const probe = page("new", inbox, "新幹線の予約方法", "https://three.example/trip");
    expect(
      suggestFolder(
        probe,
        { folders: [...folders, japanese], bookmarks: [...bookmarks, probe] },
        [],
      ),
    ).toBeNull();
  });

  it("files a Japanese page into the matching folder when that folder has more evidence", () => {
    const japanese = folder("jp", "旅行");
    const bookmarks = [
      page("e1", travel, "Lisbon hotels", "https://stay.example/lisbon"),
      page("j1", japanese, "新幹線の予約", "https://one.example/kyoto"),
      page("j2", japanese, "新幹線と温泉旅館", "https://two.example/onsen"),
      page("j3", japanese, "新幹線の切符", "https://four.example/ticket"),
    ];
    const probe = page("new", inbox, "新幹線の予約方法", "https://three.example/trip");
    expect(
      suggestFolder(
        probe,
        { folders: [...folders, japanese], bookmarks: [...bookmarks, probe] },
        [],
      )?.destination.id,
    ).toBe("jp");
  });

  it("does not treat an ambiguous single word as a decisive topic", () => {
    expect(everydayTopic(["cookie"])).toBeUndefined();
    expect(everydayTopic(["train"])).toBeUndefined();
    expect(everydayTopic(["visa"])).toBeUndefined();
    expect(everydayTopic(["neighborhood"])).toBeUndefined();
    expect(everydayTopic(["pain"])).toBeUndefined();
    expect(everydayTopic(["cookie", "recipe"])).toBe("Cooking");
    expect(everydayTopic(["train", "hotel"])).toBe("Travel");
    expect(everydayTopic(["sleep", "schedule"])).toBe("Health");
  });

  it("recognizes a custom-named folder from the pages already filed there", () => {
    const japan = folder("japan", "Japan 2027");
    const bookmarks = [
      page("j1", japan, "Kyoto hotel itinerary", "https://one.example/kyoto"),
      page("j2", japan, "Osaka flight packing", "https://two.example/osaka"),
      page("j3", japan, "Tokyo airport transfer", "https://three.example/tokyo"),
    ];
    const probe = page("new", inbox, "Nara hotel itinerary", "https://four.example/nara");
    expect(
      suggestFolder(probe, { folders: [...folders, japan], bookmarks: [...bookmarks, probe] }, [])
        ?.destination.id,
    ).toBe("japan");
  });

  it("keeps a mixed-script vote in the folder that actually holds the pages", () => {
    const travel = folder("travel-en", "Travel");
    const japanese = folder("jp", "旅行");
    const bookmarks = [
      page("e1", travel, "京都旅行の計画", "https://one.example/kyoto"),
      page("e2", travel, "大阪旅行の持ち物", "https://two.example/osaka"),
      page("e3", travel, "奈良旅行の地図", "https://three.example/nara"),
      page("e4", travel, "北海道旅行の準備", "https://four.example/hokkaido"),
      page("j1", japanese, "Lisbon hotels", "https://five.example/lisbon"),
    ];
    const probe = page("new", inbox, "福岡旅行の計画", "https://six.example/fukuoka");
    expect(
      suggestFolder(
        probe,
        { folders: [...folders, travel, japanese], bookmarks: [...bookmarks, probe] },
        [],
      )?.destination.id,
    ).toBe("travel-en");
  });

  it("covers Korean folder names and mixed Korean-English libraries", () => {
    expect(titleScript("여행")).toBe("hangul");
    const korean = folder("ko", "요리");
    const english = folder("cook-en", "Cooking");
    const bookmarks = [
      page("k1", korean, "김치찌개 끓이는 법", "https://one.example/kimchi"),
      page("k2", korean, "된장찌개 레시피", "https://two.example/doenjang"),
      page("k3", korean, "잡채 만드는 순서", "https://three.example/japchae"),
      page("e1", english, "Weeknight tomato pasta", "https://four.example/pasta"),
    ];
    const probe = page("new", inbox, "미역국 요리 레시피", "https://five.example/soup");
    expect(
      suggestFolder(
        probe,
        { folders: [...folders, korean, english], bookmarks: [...bookmarks, probe] },
        [],
      )?.destination.id,
    ).toBe("ko");
  });
});
