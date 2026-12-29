// A clue repeated within one destination still distinguishes it from
// the others. Measure rarity across candidate folders, once per folder.
export function inverseFolderFrequency(folderCount: number, matchingFolders: number) {
  return 1 + Math.log((1 + folderCount) / (1 + matchingFolders));
}
