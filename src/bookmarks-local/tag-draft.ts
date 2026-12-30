import { BOOKMARK_TAG_MAX_CHARS, BOOKMARK_TAGS_PER_BOOKMARK } from "../lib/bookmarks/tags";
import { TagTextSchema } from "../lib/bookmarks/tag-text";

export const TAG_INPUT_LIMIT = (BOOKMARK_TAG_MAX_CHARS + 2) * BOOKMARK_TAGS_PER_BOOKMARK - 2;

export function draftTags(value: string): string[] {
  return value
    .split(/[,，;،、\n]/u)
    .map((item) => item.normalize("NFC").trim())
    .filter(Boolean);
}

// Check before the storage API deduplicates and caps rows. A manual edit
// should never lose a thirteenth tag without the person noticing.
export function tagsFit(value: string) {
  const items = draftTags(value);
  return (
    new Set(items.map((item) => item.toLocaleLowerCase())).size <= BOOKMARK_TAGS_PER_BOOKMARK &&
    items.every((item) => TagTextSchema.safeParse(item).success)
  );
}
