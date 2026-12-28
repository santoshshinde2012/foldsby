import { useMemo, useState } from "react";
import { FOCUS } from "../../bookmarks/components";
import { Icon } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { formatNumber, t } from "../../i18n";
import { COLLECTION_PREFIX } from "../../lib/bookmarks/search";
import type { ManagerFolder } from "../../lib/bookmarks/manager";
import type { SmartCollection } from "./smart-collections";

const pageSize = 50;

interface Props {
  collections: readonly SmartCollection[];
  folders: ReadonlyMap<string, ManagerFolder>;
  busy: boolean;
  previewTopics: (keywords: ReadonlyMap<string, string>) => void;
}

export function SmartCollections({ collections, folders, busy, previewTopics }: Props) {
  const [filter, setFilter] = useState("");
  // Scope approvals to these exact proposals, never to reusable topic labels.
  const [selected, setSelected] = useState<ReadonlySet<SmartCollection>>(() => new Set());
  const [limits, setLimits] = useState<ReadonlyMap<SmartCollection, number>>(() => new Map());
  const indexed = useMemo(
    () =>
      collections.map((group) => ({
        group,
        members: group.members.map((member) => ({
          member,
          text: [folders.get(member.id)!.path, member.topic, member.context]
            .join(" ")
            .toLocaleLowerCase(),
        })),
      })),
    [collections, folders],
  );
  // A filter finds whole groups. Put matching paths first even when a
  // match would otherwise be on a later page. Keep every member reviewable.
  const query = filter.trim().toLocaleLowerCase();
  const shown = useMemo(
    () =>
      indexed.flatMap(({ group, members }) => {
        const limit = limits.get(group) ?? pageSize;
        const whole = !query || group.name.toLocaleLowerCase().includes(query);
        const hits = whole ? members : members.filter(({ text }) => text.includes(query));
        if (!hits.length) return [];
        const visible = hits.slice(0, limit);
        if (!whole && visible.length < limit) {
          for (const item of members) {
            if (!item.text.includes(query)) visible.push(item);
            if (visible.length === limit) break;
          }
        }
        return [{ group, visible, complete: visible.length === members.length }];
      }),
    [indexed, limits, query],
  );
  const picked = shown.filter(({ group, complete }) => complete && selected.has(group));
  const members = picked.flatMap(({ group }) => group.members);
  const keywords = new Map(members.map(({ id, context }) => [id, context]));
  const conflict = keywords.size !== members.length;

  return (
    <>
      <input
        type="search"
        aria-label={t("folders_filter")}
        placeholder={t("folders_filter")}
        className={
          "mb-3 h-8 min-w-0 shrink-0 rounded-lg border border-line-strong bg-surface px-3 text-caption sm:self-end " +
          FOCUS
        }
        value={filter}
        onChange={(event) => {
          setSelected(new Set());
          setLimits(new Map());
          setFilter(event.target.value);
        }}
      />
      <div className="min-h-24 overflow-y-auto pb-4" key={query}>
        {!shown.length && (
          <p role="status" className="py-6 text-center text-muted">
            {t("folders_none")}
          </p>
        )}
        {shown.map(({ group, visible, complete }) => (
          <section
            key={group.members[0]!.id}
            aria-label={group.name}
            className="mb-3 overflow-hidden rounded-xl border border-line bg-surface last:mb-0"
          >
            <label className="flex cursor-pointer flex-wrap items-center gap-2 bg-raised px-4 py-3">
              <input
                type="checkbox"
                disabled={busy || !complete}
                aria-label={[
                  t("cleanup_select"),
                  group.name,
                  t("bookmarks_folders_nav_label"),
                  formatNumber(group.members.length),
                ].join(" · ")}
                checked={complete && selected.has(group)}
                onChange={() => {
                  const next = new Set(selected);
                  if (next.has(group)) next.delete(group);
                  else next.add(group);
                  setSelected(next);
                }}
              />
              <bdi className="min-w-0 break-words font-semibold">{group.name}</bdi>
              <span className="ms-auto text-caption text-muted">
                {t("bookmarks_folders_nav_label")} ·{" "}
                {!complete && <>{formatNumber(visible.length)} / </>}
                {formatNumber(group.members.length)}
              </span>
            </label>
            <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-caption text-muted">
              <Icon name="search" />
              <code className="select-all break-words" dir="ltr">
                {COLLECTION_PREFIX}
                {group.name}
              </code>
            </div>
            <ul className="divide-y divide-line">
              {visible.map(({ member: { id, topic, context } }) => (
                <li key={id} className="space-y-1.5 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex min-w-0 items-center gap-2 font-medium">
                      <Icon name="folder" className="shrink-0 text-link" />
                      <bdi className="min-w-0 break-words">{folders.get(id)!.path}</bdi>
                    </span>
                    <bdi className="ms-auto break-words rounded-md bg-segment-on px-2 py-1 text-caption text-segment-on-ink">
                      {topic}
                    </bdi>
                  </div>
                  <p className="break-words text-caption text-muted">
                    {t("folders_context")} · <bdi className="text-ink">{context}</bdi>
                  </p>
                </li>
              ))}
            </ul>
            {!complete && (
              <div className="flex justify-center border-t border-line p-2">
                <Button
                  size="sm"
                  disabled={busy}
                  aria-label={[
                    t("cleanup_more"),
                    group.name,
                    formatNumber(group.members.length - visible.length),
                  ].join(" · ")}
                  onClick={() =>
                    setLimits((current) => new Map(current).set(group, visible.length + pageSize))
                  }
                >
                  {t("cleanup_more")} · {formatNumber(group.members.length - visible.length)}
                </Button>
              </div>
            )}
          </section>
        ))}
      </div>
      {conflict && (
        <p role="alert" className="text-danger-ink">
          {t("folders_stale")}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line py-3">
        <p role="status" className="me-auto text-caption text-muted">
          {t("smart_collections_title")} · {formatNumber(picked.length)} /{" "}
          {formatNumber(collections.length)}
        </p>
        <Button
          variant="primary"
          disabled={busy || conflict || !keywords.size}
          onClick={() => previewTopics(keywords)}
        >
          {t("folders_preview")} · {formatNumber(keywords.size)}
        </Button>
      </div>
    </>
  );
}
