import { useEffect, useState } from "react";
import { t } from "../../i18n";
import { learnedFolderNames } from "../../lib/bookmarks/db";
import type { LibraryData } from "../library-data";
import type { ReviewRow } from "./cleanup";
import { applyCleanup, finishCleanup } from "./cleanup-apply";
import { readCleanupReceipt, type CleanupReceipt } from "./cleanup-receipt";
import { planCleanup } from "./cleanup-plan";
import { planMixedGroups, type MixedGroup } from "./mixed-groups";
import { planNativeCollections, type NativeCollection } from "./native-collections";
import { analyzeCollections } from "./collection-analysis";
import { useFolderScan } from "./useFolderScan";

async function scan(data: LibraryData, checkpoint: () => Promise<void>) {
  return analyzeCollections(data, t, await learnedFolderNames(), checkpoint);
}

// One coordinator owns the lifetime of the snapshot, its approval and
// its recovery receipt. Views can request an action, never submit operations.
export function useCleanupReview(snapshot: LibraryData, onChange: () => void) {
  const result = useFolderScan(snapshot, scan);
  const [receipt, setReceipt] = useState<CleanupReceipt | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const load = () =>
      void readCleanupReceipt().then(
        (saved) => {
          if (active) setReceipt(saved);
        },
        () => {
          if (active) setError(t("folders_failed"));
        },
      );
    load();
    return () => {
      active = false;
    };
  }, []);
  async function run(action: () => Promise<CleanupReceipt | null>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setReceipt(await action());
      onChange();
    } catch (reason) {
      const code = reason instanceof Error ? reason.message : "";
      setError(
        t(
          code === "pending"
            ? "folders_pending"
            : code === "stale"
              ? "folders_stale"
              : "folders_failed",
        ),
      );
      try {
        setReceipt(await readCleanupReceipt());
      } catch {
        setReceipt(undefined);
      }
    } finally {
      setBusy(false);
    }
  }
  async function finish(undo: boolean) {
    if (!receipt) return;
    await run(async () => {
      await finishCleanup(receipt, undo);
      return null;
    });
  }

  function applyMixed(chosen: readonly MixedGroup[]) {
    void run(() => applyCleanup(planMixedGroups(snapshot, chosen).operations, snapshot));
  }
  function applyNative(chosen: readonly NativeCollection[]) {
    void run(() => applyCleanup(planNativeCollections(snapshot, chosen).operations, snapshot));
  }
  function apply(chosen: ReviewRow[]) {
    void run(() => {
      const selected = new Set(chosen.map((row) => row.source));
      return applyCleanup(planCleanup(snapshot, chosen, selected).operations, snapshot);
    });
  }
  return {
    result,
    receipt,
    busy,
    error,
    clearError: () => setError(""),
    finish,
    applyNative,
    applyMixed,
    apply,
  };
}
