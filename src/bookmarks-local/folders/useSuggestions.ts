import { useMemo } from "react";
import { uiLanguage } from "../../i18n";
import type { LibraryData } from "../library-data";
import { analyzeLibrary, fields, selectionKey, type Recommendation } from "./analysis";

import { useFolderScan } from "./useFolderScan";

function scan(snapshot: LibraryData, checkpoint: () => Promise<void>): Promise<Recommendation[]> {
  return analyzeLibrary(snapshot, uiLanguage(), checkpoint);
}

export function useSuggestions(snapshot: LibraryData) {
  const result = useFolderScan(snapshot, scan);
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
