import { t } from "../../i18n";
import type { ManagerData } from "../../lib/bookmarks/manager";
import { canFileIn } from "../moves";
import { eligibleDestination } from "./eligibility";
import type { Review } from "./session";

export function reviewedFolders(data: ManagerData, source: Review["source"]) {
  return data.folders.filter((folder) => canFileIn(source, folder) && eligibleDestination(folder));
}

export function reason({ reason, evidence }: Review["proposal"]): string {
  switch (reason) {
    case "site":
      return t("bookmarks_save_site", { site: evidence });
    case "topic":
      return t("bookmarks_save_topic", { topic: evidence });
    case "name":
      return t("bookmarks_save_name");
    case "learned":
      return t("bookmarks_save_learned");
  }
}
