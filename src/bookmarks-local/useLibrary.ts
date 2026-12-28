import { useCallback, useEffect, useRef, useState } from "react";
import { readPendingMove } from "./moves";
import type { TidyUndo } from "../lib/bookmarks/tidy";
import { onBookmarkTreeChanged } from "../lib/bookmarks/manager";
import { libraryChanged, loadLibrary, type LibraryData } from "./library-data";

// Tree and local edit events can overlap. A slow older read cannot restore a stale
// proposal, or attach a note to the URL that replaced its reviewed bookmark.
export function useLibrary() {
  const [data, setData] = useState<LibraryData | null>(null);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const current = useRef<LibraryData | null>(null);
  const refresh = useCallback((invalidate = false) => {
    const own = ++generation.current;
    // A later native refresh must not resurrect a cached private snapshot
    // while an invalidating storage read is still in flight.
    if (invalidate) current.current = null;
    void loadLibrary(current.current).then(
      (next) => {
        if (own !== generation.current) return;
        current.current = next;
        setData(next);
        setFailed(false);
      },
      () => {
        if (own === generation.current) setFailed(true);
      },
    );
  }, []);
  useEffect(() => {
    const unsubscribe = onBookmarkTreeChanged(() => refresh(false));
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (libraryChanged(changes)) refresh(true);
    };
    chrome.storage.local.onChanged.addListener(changed);
    refresh(true);
    // Invalidate outstanding reads, including requests started after mount.
    const invalidate = () => {
      generation.current++;
    };
    return () => {
      invalidate();
      unsubscribe();
      chrome.storage.local.onChanged.removeListener(changed);
    };
  }, [refresh]);
  return { data, failed, refresh: () => refresh(true) };
}

// Session writes happen both before and after a move. The journal has its own
// read lifecycle so a native tree event cannot accidentally unlock the next move.
export function useRecovery() {
  const [pending, setPending] = useState<TidyUndo | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(() => {
    const own = ++generation.current;
    void readPendingMove().then(
      (next) => {
        if (own !== generation.current) return;
        setPending(next);
        setFailed(false);
        setReady(true);
      },
      () => {
        if (own === generation.current) setFailed(true);
      },
    );
  }, []);
  useEffect(() => {
    let timer: number | undefined;
    const changed = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 250);
    };
    chrome.storage.session.onChanged.addListener(changed);
    refresh();
    // Invalidate outstanding reads, including requests started after mount.
    const invalidate = () => {
      generation.current++;
    };
    return () => {
      invalidate();
      chrome.storage.session.onChanged.removeListener(changed);
      window.clearTimeout(timer);
    };
  }, [refresh]);
  return { pending, ready, failed, refresh };
}
