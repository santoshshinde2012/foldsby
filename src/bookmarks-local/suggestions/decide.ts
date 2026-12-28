import type { TidyUndo } from "../../lib/bookmarks/tidy";
import { fileBookmark } from "../moves";
import { applyDecision, type Decision } from "./approval";
import { learnChoice, missChoice } from "./learning";
import { recentSave, rememberSave, suggestionsEnabled, withSaveLock, type Review } from "./session";

export type { Decision } from "./approval";

// All three views share one permission check, save lock and recovery path.
const operations = {
  current: recentSave,
  enabled: suggestionsEnabled,
  learn: learnChoice,
  miss: missChoice,
  move: fileBookmark,
  clear: () => rememberSave(null),
};

export function decide(
  review: Review,
  choice: Decision,
  previous?: TidyUndo,
): Promise<TidyUndo | null> {
  return withSaveLock(() => applyDecision(operations, review, choice, previous));
}
