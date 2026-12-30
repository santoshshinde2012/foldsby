import { FOCUS } from "../bookmarks/components";
import { t } from "../i18n";
import { MAX_CONTEXT_CHARS } from "../lib/bookmarks/folder-limits";
import { BOOKMARK_TAGS_PER_BOOKMARK } from "../lib/bookmarks/tags";
import { draftTags, TAG_INPUT_LIMIT } from "./tag-draft";
import { topicKey, type Topic } from "../lib/bookmarks/topic-catalog";

/** A topic assignment is ordinary editable text. Removing a topic can
 * never erase a tag or rewrite a person's folder description. */
export function TopicPicker({
  topics,
  value,
  onChange,
  folder = false,
  disabled = false,
}: {
  topics: readonly Topic[] | undefined;
  value: string;
  onChange: (next: string) => void;
  folder?: boolean;
  disabled?: boolean;
}) {
  if (!topics?.length) return null;
  const existing = new Set(draftTags(value).map(topicKey));
  const prefix = value
    .trimEnd()
    .replace(/[,，;،、]+$/u, "")
    .trimEnd();
  const append = (name: string) => (prefix ? prefix + ", " + name : name);
  const options = [...topics].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <select
      aria-label={t("topics_add_to_context")}
      disabled={disabled}
      value=""
      onChange={(e) => onChange(append(e.target.value))}
      className={
        "min-h-9 w-full min-w-0 truncate rounded-lg border border-line bg-surface px-2 text-caption font-medium text-link " +
        FOCUS
      }
    >
      <option value="" disabled>
        {t("topics_add_to_context")}
      </option>
      {options.map(({ name, parent, aliases }) => {
        const next = append(name);
        const full = folder
          ? next.length > MAX_CONTEXT_CHARS
          : next.length > TAG_INPUT_LIMIT || existing.size >= BOOKMARK_TAGS_PER_BOOKMARK;
        return (
          <option
            dir="auto"
            key={name}
            value={name}
            disabled={full || [name, ...aliases].some((label) => existing.has(topicKey(label)))}
          >
            {parent ? parent + " › " + name : name}
          </option>
        );
      })}
    </select>
  );
}
