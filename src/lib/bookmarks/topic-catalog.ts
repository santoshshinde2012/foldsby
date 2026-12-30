import { z } from "zod";
import { TagTextSchema } from "./tag-text";

export { BOOKMARK_TAG_MAX_CHARS as TOPIC_MAX_CHARS } from "./tag-text";
export const TOPIC_MAX_COUNT = 128;
export const TOPIC_MAX_ALIASES = 12;

function label(raw: string): string {
  return raw.normalize("NFC").trim().replace(/\s+/gu, " ");
}

/** The same identity must work across locales and restored browser profiles.
 * Fold non-ASCII case variants (e.g. ß and final sigma) one code point at a
 * time so context does not change the result. Preserve the dotless i. */
export function topicKey(raw: string): string {
  return label(raw)
    .toLowerCase()
    .replace(/\P{ASCII}/gu, (char) => (char === "ı" ? char : char.toUpperCase().toLowerCase()))
    .normalize("NFC");
}

export const TopicTextSchema = z.string().transform(label).pipe(TagTextSchema);
const TopicSchema = z.strictObject({
  name: TopicTextSchema,
  aliases: TopicTextSchema.array().max(TOPIC_MAX_ALIASES),
  parent: TopicTextSchema.optional(),
});
export type Topic = z.infer<typeof TopicSchema>;

/** Every label identifies exactly one node. Only canonical names are edges,
 * so editing an alias never redirects a child to a different topic. */
export const TopicCatalogSchema = TopicSchema.array()
  .max(TOPIC_MAX_COUNT)
  .transform((topics, ctx) => {
    const labels = new Set<string>();
    const byName = new Map<string, Topic>();
    for (const topic of topics) {
      for (const text of [topic.name, ...topic.aliases]) {
        const key = topicKey(text);
        if (labels.has(key)) {
          ctx.addIssue({ code: "custom", message: "Duplicate topic name or alias" });
          return z.NEVER;
        }
        labels.add(key);
      }
      byName.set(topicKey(topic.name), topic);
    }

    // Resolve forward references before walking the parent chains.
    const parents = new Map<string, string>();
    for (const topic of topics) {
      if (!topic.parent) continue;
      const parent = byName.get(topicKey(topic.parent));
      if (!parent) {
        ctx.addIssue({ code: "custom", message: "Unknown parent topic" });
        return z.NEVER;
      }
      topic.parent = parent.name;
      parents.set(topic.name, parent.name);
    }
    for (const { name, parent } of topics) {
      const seen = new Set([name]);
      for (let next = parent; next; next = parents.get(next)) {
        if (seen.has(next)) {
          ctx.addIssue({ code: "custom", message: "Circular topic relationship" });
          return z.NEVER;
        }
        seen.add(next);
      }
    }
    return topics;
  });
