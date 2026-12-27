import { useEffect, useMemo, useState } from "react";
import { uiLanguage } from "../../i18n";
import type { LibraryData } from "../library-data";
import { analyzeLibrary, fields, selectionKey, type Recommendation } from "./analysis";

export function useSuggestions(snapshot: LibraryData) {
  const [result, setResult] = useState<Recommendation[] | "failed" | null>(null);
  useEffect(() => {
    let active = true;
    let lastYield = performance.now();
    async function checkpoint() {
      if (performance.now() - lastYield >= 8) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
      if (!active) throw new DOMException("Cancelled", "AbortError");
    }
    const timer = window.setTimeout(() => {
      void analyzeLibrary(snapshot, uiLanguage(), checkpoint).then(
        (rows) => {
          if (active) setResult(rows);
        },
        () => {
          if (active) setResult("failed");
        },
      );
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [snapshot]);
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
