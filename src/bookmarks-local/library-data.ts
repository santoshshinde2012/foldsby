import { useCallback, useEffect, useRef, useState } from "react";
import { getManagerData, onBookmarkTreeChanged, type ManagerData } from "../lib/bookmarks/manager";
import {
  getBookmarkKnowledgeReview,
  type BookmarkKnowledgeReviewItem,
} from "../lib/bookmarks/knowledge";
import { inheritedContexts, readContexts } from "../lib/bookmarks/folder-context";
import { BOOKMARK_DATA_KEYS } from "../lib/bookmarks/data-keys";
import { readPendingMove } from "./moves";
import type { TidyUndo } from "../lib/bookmarks/tidy";

export interface LibraryData extends ManagerData {
  paused: BookmarkKnowledgeReviewItem[];
  contexts: ReadonlyMap<string, string>;
}

export async function loadLibrary(): Promise<LibraryData> {
  const data = await getManagerData();
  const [notes, contexts] = await Promise.all([
    getBookmarkKnowledgeReview(data.bookmarks),
    readContexts(data.folders),
  ]);
  const inherited = inheritedContexts(data.folders, contexts);
  const live = new Map(notes.filter((n) => n.status === "live").map((n) => [n.bookmarkId, n.note]));
  return {
    folders: data.folders,
    contexts,
    bookmarks: data.bookmarks.map((bookmark) => {
      const note = live.get(bookmark.id);
      const folderContext = inherited.get(bookmark.parentId);
      if (!note && !folderContext) return bookmark;
      return {
        ...bookmark,
        ...(note ? { note } : {}),
        ...(folderContext ? { folderContext } : {}),
      };
    }),
    paused: notes.filter((n) => n.status !== "live"),
  };
}

// Tree and local edit events can overlap. A slow older read cannot restore a stale
// proposal, or attach a note to the URL that replaced its reviewed bookmark.
export function useLibrary() {
  const [data, setData] = useState<LibraryData | null>(null);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(() => {
    const own = ++generation.current;
    void loadLibrary().then(
      (next) => {
        if (own !== generation.current) return;
        setData(next);
        setFailed(false);
      },
      () => {
        if (own === generation.current) setFailed(true);
      },
    );
  }, []);
  useEffect(() => {
    const unsubscribe = onBookmarkTreeChanged(refresh);
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (Object.values(BOOKMARK_DATA_KEYS).some((key) => changes[key])) refresh();
    };
    chrome.storage.local.onChanged.addListener(changed);
    refresh();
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
  return { data, failed, refresh };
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
    setReady(false);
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
