import { hasConsent } from "../consent";
import { z } from "zod";
import type { ManagerData } from "../../lib/bookmarks/manager";
import { canFileIn } from "../moves";

// Only the latest save is actionable. There is no parallel bookmark history.
// Chrome's own item and folder IDs are authoritative, never a displayed label.
export const SAVE_KEY = "bookmarks.recentSave";
export const POPUPS_KEY = "bookmarks.showFolderPopups";
export const ENABLED_KEY = "bookmarks.suggestOnSave";
const identity = z.string().min(1).max(256);
const Save = z
  .object({
    id: identity,
    parentId: identity,
    ancestors: z.array(identity),
    title: z.string().max(4096),
    url: z.string().max(2048),
    dateAdded: z.number().nonnegative(),
    proposal: z
      .object({
        id: identity,
        path: z.string(),
        name: z.string().min(1),
        reason: z.enum(["learned", "site", "topic", "name", "content", "path", "keywords"]),
        evidence: z.string(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type RecentSave = z.infer<typeof Save>;

export function parseSave(value: unknown): RecentSave | null {
  return value === undefined ? null : Save.parse(value);
}

async function readSwitch(key: string): Promise<boolean> {
  const value = (await chrome.storage.local.get(key))[key];
  return value === undefined || z.boolean().parse(value);
}

export const suggestionsEnabled = async () => (await hasConsent()) && readSwitch(ENABLED_KEY);
export const popupsEnabled = () => readSwitch(POPUPS_KEY);

export async function recentSave(): Promise<RecentSave | null> {
  return parseSave((await chrome.storage.session.get(SAVE_KEY))[SAVE_KEY]);
}

export async function rememberSave(value: RecentSave | null): Promise<void> {
  if (!value) return chrome.storage.session.remove(SAVE_KEY);
  await chrome.storage.session.set({ [SAVE_KEY]: Save.parse(value) });
}

// Coordinate the worker and every open library/popup. Never let an old
// approval clear a newer save or teach the programmatic move a second time.
export function withSaveLock<T>(operation: () => Promise<T>): Promise<T> {
  return navigator.locks.request("foldsby-recent-save", operation);
}

export function matchSave(data: ManagerData, saved: RecentSave) {
  const proposal = saved.proposal;
  if (!proposal) return null;
  const bookmark = data.bookmarks.find((item) => item.id === saved.id);
  const source = data.folders.find((folder) => folder.id === saved.parentId);
  const destination = data.folders.find((folder) => folder.id === proposal.id);
  if (
    !bookmark ||
    bookmark.title !== saved.title ||
    bookmark.url !== saved.url ||
    bookmark.dateAdded !== saved.dateAdded ||
    bookmark.parentId !== saved.parentId ||
    !source ||
    !destination ||
    destination.path !== proposal.path ||
    !canFileIn(source, destination)
  )
    return null;
  return { bookmark, source, destination, proposal, saved };
}
export type Review = NonNullable<ReturnType<typeof matchSave>>;
