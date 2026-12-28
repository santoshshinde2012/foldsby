import type { FilingRule } from "../../shared/bookmarks";
import { suggestFolder } from "./rank";
import {
  INDEPENDENT_LIBRARY,
  materializeIndependent,
  type IndependentLibrary,
} from "./independent-corpus";

export interface IndependentEvalReport {
  library: string;
  cases: number;
  suggested: number;
  correct: number;
  wrong: number;
  abstain: number;
  missed: number;
  accuracy: number;
  coverage: number;
  wrongRate: number;
}

function inboxCopy<T extends { parentId: string; folderName: string; folderPath: string }>(
  bookmark: T,
): T {
  return {
    ...bookmark,
    parentId: "inbox",
    folderName: "Inbox",
    folderPath: "Other bookmarks / Inbox",
  };
}

/** Leave-one-out suggestion check. Abstain pages are correct only when silent. */
export function evaluateIndependent(
  library: IndependentLibrary = INDEPENDENT_LIBRARY,
  rules: readonly FilingRule[] = [],
): IndependentEvalReport {
  const { folders, bookmarks, abstainIds } = materializeIndependent(library);
  let suggested = 0;
  let correct = 0;
  let wrong = 0;
  let abstain = 0;
  let missed = 0;
  for (const bookmark of bookmarks) {
    const probe = inboxCopy(bookmark);
    const rest = bookmarks.filter((row) => row.id !== bookmark.id);
    const suggestion = suggestFolder(probe, { folders, bookmarks: [...rest, probe] }, rules);
    const shouldAbstain = abstainIds.has(bookmark.id);
    if (!suggestion) {
      abstain += 1;
      if (shouldAbstain) correct += 1;
      else missed += 1;
      continue;
    }
    suggested += 1;
    if (!shouldAbstain && suggestion.destination.id === bookmark.parentId) correct += 1;
    else wrong += 1;
  }
  const cases = bookmarks.length;
  return {
    library: library.name,
    cases,
    suggested,
    correct,
    wrong,
    abstain,
    missed,
    accuracy: cases ? correct / cases : 0,
    coverage: cases ? suggested / cases : 0,
    wrongRate: cases ? wrong / cases : 0,
  };
}
