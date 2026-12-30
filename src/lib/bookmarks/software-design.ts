// Exact phrases keep "system", "design" and "pattern" out of the single-word
// classifier. The same labels power topic discovery, naming and local search.
export const visualDesignTopic = ["Design", undefined, "Design resources"] as const;
export const softwareDesignTopics = [
  ["System Design", "Software design", "System architecture"],
  ["Design Patterns", "Software design", "Design pattern"],
] as const;

const phrases = new Map<string, string>();
for (const [name, , alias] of softwareDesignTopics) {
  for (const text of [name, alias]) phrases.set(text.toLowerCase(), name);
}

const phrase = new RegExp(
  String.raw`(?<![\p{L}\p{M}\p{N}])(?:${[...phrases.keys()].join("|")})(?![\p{L}\p{M}\p{N}])`,
  "giu",
);

export function softwareDesignEvidence(title: string) {
  const topics = new Set<string>();
  // Keep sensitive tokens as hard boundaries. Removing a URL between two
  // words must never create a name from an otherwise unrelated sentence.
  const remaining = title
    .slice(0, 256)
    .replace(/\S*[@?=#%/\\]\S*/gu, "\n")
    .replace(/[ \t]+/gu, " ")
    .replace(phrase, (label) => {
      const subject = phrases.get(label.toLowerCase());
      if (!subject) return label;
      topics.add(subject);
      return " | ";
    });
  return { topics, remaining };
}

// Ignore only this occurrence of the built-in visual "Design" label. A
// separate Design reference in the same title or another field still counts.
export function qualifiedDesign(tokens: readonly string[], i: number): boolean {
  const separator = (s: string | undefined) => s === " " || s === "-" || s === "_";
  const left = tokens[i - 2];
  const right = tokens[i + 2];
  return (
    (separator(tokens[i - 1]) && (left === "software" || phrases.has(left + " design"))) ||
    (separator(tokens[i + 1]) && phrases.has("design " + right))
  );
}
