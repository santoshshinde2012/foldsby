// These are fixed library destinations. No bookmark, page or search data
// belongs in a toolbar command or a library URL.
export const folderShortcuts = [
  { id: "review-names", label: "organize_names", tool: "suggest" },
  { id: "group-folders", label: "organize_groups", tool: "cleanup" },
] as const;

export type FolderShortcut = (typeof folderShortcuts)[number];

export function folderShortcut(id: string | number) {
  return folderShortcuts.find((item) => item.id === id);
}
