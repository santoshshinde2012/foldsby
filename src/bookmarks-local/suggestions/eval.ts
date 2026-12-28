import type { FilingRule } from "../../shared/bookmarks";
import { rankFolders, suggestFolder } from "./rank";
import {
  HOLDOUT_LIBRARY,
  TUNE_LIBRARY,
  largeLibrary,
  materialize,
  type EvalLibrary,
} from "./eval-corpus";

export interface EvalReport {
  library: string;
  cases: number;
  suggested: number;
  top1: number;
  top3: number;
  abstain: number;
  wrong: number;
  top1Accuracy: number;
  top3Accuracy: number;
  coverage: number;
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

export function evaluateLibrary(
  library: EvalLibrary,
  rules: readonly FilingRule[] = [],
): EvalReport {
  const { folders, bookmarks } = materialize(library);
  let suggested = 0;
  let top1 = 0;
  let top3 = 0;
  let abstain = 0;
  let wrong = 0;
  for (const bookmark of bookmarks) {
    const probe = inboxCopy(bookmark);
    const rest = bookmarks.filter((row) => row.id !== bookmark.id);
    const data = { folders, bookmarks: [...rest, probe] };
    const suggestion = suggestFolder(probe, data, rules);
    const ranked = rankForEval(probe, data, rules);
    if (!suggestion) {
      abstain += 1;
      if (ranked.slice(0, 3).includes(bookmark.parentId)) top3 += 1;
      continue;
    }
    suggested += 1;
    if (suggestion.destination.id === bookmark.parentId) top1 += 1;
    else wrong += 1;
    if (ranked.slice(0, 3).includes(bookmark.parentId)) top3 += 1;
  }
  const cases = bookmarks.length;
  return {
    library: library.name,
    cases,
    suggested,
    top1,
    top3,
    abstain,
    wrong,
    top1Accuracy: cases ? top1 / cases : 0,
    top3Accuracy: cases ? top3 / cases : 0,
    coverage: cases ? suggested / cases : 0,
  };
}

/** Ranked destination ids, best first. The baseline ranker returns one winner. */
export function rankForEval(
  bookmark: Parameters<typeof suggestFolder>[0],
  data: Parameters<typeof suggestFolder>[1],
  rules: readonly FilingRule[],
): string[] {
  return rankFolders(bookmark, data, rules).map((row) => row.destination.id);
}

export function evaluateHoldout(): EvalReport {
  return evaluateLibrary(HOLDOUT_LIBRARY);
}

export function evaluateTune(): EvalReport {
  return evaluateLibrary(TUNE_LIBRARY);
}

export function measureLatency(size = 6000, repeats = 20): { size: number; medianMs: number } {
  const { folders, bookmarks } = largeLibrary(size);
  const probe = {
    ...bookmarks[0]!,
    id: "probe",
    parentId: "inbox",
    folderName: "Inbox",
    folderPath: "Other bookmarks / Inbox",
    url: "https://alpha-0.example/new",
    host: "alpha-0.example",
    title: "alpha notes new",
  };
  const data = { folders, bookmarks: [...bookmarks, probe] };
  for (let i = 0; i < 3; i++) suggestFolder(probe, data, []);
  const samples: number[] = [];
  for (let i = 0; i < repeats; i++) {
    const start = performance.now();
    suggestFolder(probe, data, []);
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return { size, medianMs: samples[Math.floor(samples.length / 2)]! };
}
