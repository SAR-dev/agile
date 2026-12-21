"use client";

import { useLocale } from "next-intl";
import { PersonLink } from "@/components/people/person-link";
import { formatDateTime } from "@/lib/format/date";
import { cn } from "@/lib/utils";
import { formatCommentTime } from "./comment-time";

/** Author, time and markers on one line. Same typography on every surface. */
export function CommentMeta({
  name,
  authorId,
  createdAt,
  editedLabel,
  deletedLabel,
  resolvedLabel,
  className,
}: {
  name: string;
  authorId?: string;
  createdAt: string;
  /** Pass the localized "edited" text to show the marker. */
  editedLabel?: string | null;
  /** Pass the localized "(deleted)" text to show the marker next to the time. */
  deletedLabel?: string | null;
  /** Pass the localized "Resolved" text to show the marker. */
  resolvedLabel?: string | null;
  className?: string;
}) {
  const locale = useLocale();
  return (
    <div data-slot="comment-meta" className={cn("flex flex-wrap items-baseline gap-x-2 gap-y-0.5", className)}>
      <PersonLink id={authorId}>
        <span className="text-sm font-medium">{name}</span>
      </PersonLink>
      <time
        dateTime={createdAt}
        title={formatDateTime(createdAt, locale)}
        suppressHydrationWarning
        className="text-xs text-muted-foreground"
      >
        {formatCommentTime(createdAt, locale)}
      </time>
      {editedLabel ? <span className="text-xs text-muted-foreground">{editedLabel}</span> : null}
      {deletedLabel ? <span className="text-xs text-muted-foreground">{deletedLabel}</span> : null}
      {resolvedLabel ? <span className="text-xs text-muted-foreground">{resolvedLabel}</span> : null}
    </div>
  );
}
