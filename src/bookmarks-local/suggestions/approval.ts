import type { TidyUndo } from "../../lib/bookmarks/tidy";
import type { ManagerFolder } from "../../lib/bookmarks/manager";
import type { RecentSave, Review } from "./session";
import { eligibleDestination } from "./eligibility";

interface ApprovalPort {
  current(): Promise<RecentSave | null>;
  enabled(): Promise<boolean>;
  learn(bookmark: Review["bookmark"], folder: ManagerFolder): Promise<boolean>;
  miss?(bookmark: Review["bookmark"], folderName: string): Promise<void>;
  move(bookmark: Review["bookmark"], folder: ManagerFolder, previous?: TidyUndo): Promise<TidyUndo>;
  clear(): Promise<void>;
}

export type Decision = "dismiss" | "keep" | ManagerFolder;

/** Called inside one save lock. A failed decision leaves the review intact. */
export async function applyDecision(
  port: ApprovalPort,
  review: Review,
  choice: Decision,
  previous?: TidyUndo,
): Promise<TidyUndo | null> {
  const latest = await port.current();
  if (JSON.stringify(latest) !== JSON.stringify(review.saved) || !(await port.enabled())) {
    throw new Error("Bookmark suggestion changed");
  }
  let journal: TidyUndo | null = null;
  if (choice === "keep") {
    // Keeping Chrome's default root dismisses this suggestion without
    // turning a generic save location into a rule.
    if (eligibleDestination(review.source) && !(await port.learn(review.bookmark, review.source))) {
      throw new Error("Bookmark choice changed");
    }
    // Keep is an explicit rejection of the suggested folder. A later move
    // already rewrites the filing rule, and Undo restores that journal.
    await port.miss?.(review.bookmark, review.destination.name);
  } else if (choice !== "dismiss") {
    if (!eligibleDestination(choice)) throw new Error("Invalid destination");
    journal = await port.move(review.bookmark, choice, previous);
  }
  await port.clear();
  return journal;
}
