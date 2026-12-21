import { Eye } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type * as React from "react";
import { PersonLink } from "@/components/people/person-link";

type WikiPageMetaProps = {
  /** False for a page that has never been published: only the "no content" note shows. */
  hasContent: boolean;
  editor: string;
  editorId?: string;
  /** ISO timestamp of the last edit, for the `<time>` element. */
  updatedAt: string;
  /** Short, already-localized relative time ("2h ago"). */
  updated: string;
  /** Absolute, already-localized date and time, shown as the tooltip. */
  updatedTitle: string;
  version: number;
  viewCount: number;
  /** The caller has an unsaved draft of this page. */
  hasDraft: boolean;
};

/** One compact row of separate facts: who edited, when, how often it was read, which version, and an unsaved draft. */
export function WikiPageMeta({
  hasContent,
  editor,
  editorId,
  updatedAt,
  updated,
  updatedTitle,
  version,
  viewCount,
  hasDraft,
}: WikiPageMetaProps) {
  const t = useTranslations("wikiPage");
  const format = useFormatter();
  return (
    <div data-slot="wiki-page-meta" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-muted-foreground">
      {hasContent ? (
        <>
          <span>
            {t.rich("editedBy", {
              editor,
              name: (chunks: React.ReactNode) => (
                <PersonLink id={editorId}>
                  <span className="font-medium text-foreground">{chunks}</span>
                </PersonLink>
              ),
            })}
          </span>
          <time dateTime={updatedAt} title={updatedTitle}>
            {updated}
          </time>
        </>
      ) : (
        <span>{t("noContentPublished")}</span>
      )}
      <span className="inline-flex items-center gap-1" title={t("views", { count: viewCount })}>
        <Eye aria-hidden className="size-3.5" />
        <span aria-hidden>{format.number(viewCount)}</span>
        <span className="sr-only">{t("views", { count: viewCount })}</span>
      </span>
      {hasContent ? (
        <span className="rounded-full bg-primary-subtle px-1.5 font-mono text-[11px] leading-5 font-medium text-primary-strong">
          {t("versionBadge", { version })}
        </span>
      ) : null}
      {hasDraft ? (
        <span className="rounded-full bg-highlight px-1.5 text-[11px] leading-5 font-medium text-foreground" title={t("draftTitle")}>
          {t("draft")}
          <span className="sr-only">: {t("draftTitle")}</span>
        </span>
      ) : null}
    </div>
  );
}
