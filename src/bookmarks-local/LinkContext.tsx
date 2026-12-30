import { useMemo } from "react";
import { t } from "../i18n";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import type { Topic } from "../lib/bookmarks/topic-catalog";
import { withTopics } from "../lib/bookmarks/topic-index";
import { draftTags, tagsFit } from "./tag-draft";
import { withLinkContext } from "./link-context";
import { TopicPicker } from "./TopicPicker";

export function LinkContext({
  bookmark,
  topics,
  tags,
  update,
  busy,
}: {
  bookmark: ManagerBookmark;
  topics: readonly Topic[] | undefined;
  tags: string;
  update: (text: string) => void;
  busy: boolean;
}) {
  // Preview the exact hierarchy that saving this draft would make searchable.
  const preview = useMemo(
    () =>
      withLinkContext(
        withTopics([{ ...bookmark, tags: draftTags(tags), suggestedKeywords: [] }], topics ?? []),
      )[0]!,
    [bookmark, tags, topics],
  );
  const rows = [
    [t("topics_matched"), preview.topicNames?.join(" · ")],
    [t("topics_inferred"), preview.suggestedKeywords?.join(" · ")],
    [t("folders_context"), bookmark.folderContext],
    [t("bookmarks_source_note_label"), bookmark.note],
    [t("topics_description"), bookmark.pageMeta],
  ] as const;
  return (
    <div className="mt-2 space-y-3">
      {!tagsFit(tags) ? (
        <p role="alert" className="text-caption text-danger-ink">
          {t("topics_tags_invalid")}
        </p>
      ) : topics?.length ? (
        <p className="text-caption text-muted">{t("topics_tags_help")}</p>
      ) : null}
      <TopicPicker topics={topics} value={tags} onChange={update} disabled={busy} />
      {rows.some(([, value]) => value) && (
        <dl className="divide-y divide-line rounded-xl border border-line px-3 text-caption">
          {rows.map(([label, value]) =>
            value ? (
              <div className="py-2.5" key={label}>
                <dt className="font-medium text-muted">{label}</dt>
                <dd dir="auto" className="mt-1 whitespace-pre-line break-words text-body">
                  {value}
                </dd>
              </div>
            ) : null,
          )}
        </dl>
      )}
    </div>
  );
}
