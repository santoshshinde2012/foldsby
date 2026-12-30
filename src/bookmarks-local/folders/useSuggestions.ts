import { useMemo } from "react";
import { learnedFolderNames } from "../../lib/bookmarks/db";
import { uiLanguage } from "../../i18n";
import type { LibraryData } from "../library-data";
import { analyzeLibrary, fields, selectionKey, type Recommendation } from "./analysis";

import { useFolderScan } from "./useFolderScan";

async function scan(
  snapshot: LibraryData,
  checkpoint: () => Promise<void>,
): Promise<Recommendation[]> {
  return analyzeLibrary(snapshot, uiLanguage(), checkpoint, await learnedFolderNames());
}

export function useSuggestions(snapshot: LibraryData, enabled = true) {
  const result = useFolderScan(snapshot, scan, enabled);
  return useMemo(() => {
    const rows = Array.isArray(result) ? result : [];
    const keys = rows.flatMap((row) =>
      fields
        .filter((field) => row[field] !== undefined)
        .map((field) => selectionKey(row.id, field)),
    );
    return { rows, keys, loading: result === null, failed: result === "failed" };
  }, [result]);
}
