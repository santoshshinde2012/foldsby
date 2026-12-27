import { useEffect, useMemo, useState } from "react";
import {
  runBookmarkAssistantCooperatively,
  type BookmarkAssistantReport,
} from "../lib/bookmarks/assistant";
import { getFilingRulesForRecovery } from "../lib/bookmarks/db";
import { findDuplicateBookmarks } from "../lib/bookmarks/dupes";
import type { ManagerData } from "../lib/bookmarks/manager";
import { searchBookmarks, type ManagerBookmark } from "../lib/bookmarks/search";

// Normalize every URL once per scope. Filtering an existing scan must not
// redo the whole duplicate index on every keystroke.
export function useDuplicateReview(scope: ManagerBookmark[], query: string, enabled: boolean) {
  const scan = useMemo(() => (enabled ? findDuplicateBookmarks(scope) : null), [scope, enabled]);
  return useMemo(() => {
    if (!scan || !query.trim()) return scan;
    const matches = new Set(searchBookmarks(scope, query).map(({ bm }) => bm.id));
    return {
      groups: scan.groups.filter((group) => group.members.some((item) => matches.has(item.id))),
      groupsTruncated: scan.groupsTruncated,
    };
  }, [scope, query, scan]);
}

type Report = Extract<BookmarkAssistantReport, { skill: "filing" }>;
interface Review {
  data: ManagerData;
  folderId: string | null;
  query: string;
  report: Report | "failed";
}

export function useFilingReview(
  data: ManagerData,
  folderId: string | null,
  query: string,
  enabled: boolean,
) {
  const [review, setReview] = useState<Review | null>(null);
  useEffect(() => {
    setReview(null);
    if (!enabled) return;
    let current = true;
    async function run() {
      try {
        const rules = await getFilingRulesForRecovery();
        if (!current) return;
        const report = await runBookmarkAssistantCooperatively(
          data,
          { skill: "filing", scopeFolderId: folderId, goal: query },
          rules,
          () => new Promise((resolve) => window.setTimeout(() => resolve(current), 0)),
        );
        if (current && report?.skill === "filing") setReview({ data, folderId, query, report });
      } catch {
        if (current) setReview({ data, folderId, query, report: "failed" });
      }
    }
    const timer = window.setTimeout(() => void run(), 150);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [data, folderId, query, enabled]);
  return enabled && review?.data === data && review.folderId === folderId && review.query === query
    ? review.report
    : null;
}
