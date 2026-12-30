// This signal can reach every extension view. Only the requesting window's
// authenticated side panel may collect the text from the service worker.
export const SELECTION_READY = "foldsby.selection.ready";
export const TAKE_SELECTION = "foldsby.selection.take";

// Browser windows have integer IDs. Chrome also uses negative sentinel IDs
// for "current" and "none", which must never redirect a pending private query.
export function isWindowId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
