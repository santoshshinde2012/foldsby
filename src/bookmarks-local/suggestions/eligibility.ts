import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { webAddress } from "../../lib/bookmarks/topic-path";
import { BOOKMARK_LIMITS } from "../../shared/bookmark-settings";

// A title may itself be a URL with credentials or a private query string.
export function suggestionTitle(title: string): string {
  return title
    .slice(0, 256)
    .replace(/https?:\/\/\S+/gi, "")
    .trim();
}

export function eligibleSaveUrl(address: string): boolean {
  return !!webAddress(address);
}

/** Permanent roots are Chrome's default save locations. A truncated folder
 * name could teach a different destination in the name-based rule ledger. */
export function eligibleDestination(folder: ManagerFolder): boolean {
  return (
    folder.parentId !== "0" &&
    folder.depth > 0 &&
    !folder.folderType &&
    !folder.unmodifiable &&
    !folder.untitled &&
    folder.name.trim().length > 0 &&
    folder.name.length <= BOOKMARK_LIMITS.MAX_FOLDER_NAME_CHARS
  );
}
