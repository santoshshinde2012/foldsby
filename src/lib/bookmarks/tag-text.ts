import { z } from "zod";

// A topic or any of its aliases can also be used as a bookmark tag.
export const BOOKMARK_TAG_MAX_CHARS = 40;
export const TagTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(BOOKMARK_TAG_MAX_CHARS)
  .regex(/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} +#._-]*$/u);
