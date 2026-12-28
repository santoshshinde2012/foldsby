import { tokenize } from "../../shared/bookmarks";

// A line boundary separates inherited context from the folder's own terms.
// Keep comma-separated alternatives independent. A phrase like "team chat"
// should never send every page mentioning "team" to a chat folder.
export function keywordPhrases(context: string) {
  // Older contexts also accept a space-separated bag of keywords.
  // Each inherited line keeps its own delimiter convention.
  return context.split("\n").flatMap((line) => {
    const parts = line.split(/[,，،、;]/u);
    if (parts.length === 1) return tokenize(line).map((term) => [term]);
    return parts.map(tokenize).filter((words) => words.length);
  });
}

export function supportedKeywords(phrases: readonly string[][], evidence?: ReadonlySet<string>) {
  return new Set(
    phrases.filter((words) => !evidence || words.every((word) => evidence.has(word))).flat(),
  );
}
