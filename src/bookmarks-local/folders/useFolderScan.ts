import { useEffect, useState } from "react";
import type { LibraryData } from "../library-data";

/** Both reviews use the same immutable Settings snapshot. Cancel on exit
 * and yield periodically so large imports never hold the dialog open. */
export function useFolderScan<Result>(
  snapshot: LibraryData,
  analyze: (data: LibraryData, checkpoint: () => Promise<void>) => Promise<Result>,
  enabled = true,
) {
  const [result, setResult] = useState<{ snapshot: LibraryData; rows: Result | "failed" } | null>(
    null,
  );
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let lastYield = performance.now();
    setResult(null);
    async function checkpoint() {
      if (performance.now() - lastYield >= 8) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
      if (!active) throw new DOMException("Cancelled", "AbortError");
    }
    const timer = window.setTimeout(() => {
      void analyze(snapshot, checkpoint).then(
        (rows) => {
          if (active) setResult({ snapshot, rows });
        },
        () => {
          if (active) setResult({ snapshot, rows: "failed" });
        },
      );
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [snapshot, analyze, enabled]);
  // Never render an earlier scan against a newer set of native IDs.
  return result?.snapshot === snapshot ? result.rows : null;
}
