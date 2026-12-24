"use client";

import { Pin } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type * as React from "react";
import { formatDateTime } from "@/lib/format/date";
import { formatCommentTime } from "./comment-time";

/**
 * The summary thread at the top of a discussion: a tinted block with a "Pinned"
 * label and "Pinned by <name> · <time>". The name is missing once that account is deleted.
 */
export function PinnedComment({ name, pinnedAt, children }: { name?: string | null; pinnedAt: string; children: React.ReactNode }) {
  const t = useTranslations("tickets");
  const locale = useLocale();
  return (
    <div data-slot="pinned-comment" className="rounded-lg bg-primary-subtle/50 px-3 pt-2">
      <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <Pin className="size-3.5 shrink-0 text-primary-strong" aria-hidden="true" />
        <span className="mr-1 font-medium text-primary-strong">{t("pinnedLabel")}</span>
        <span>{name ? t("pinnedBy", { name }) : t("pinnedByUnknown")}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={pinnedAt} title={formatDateTime(pinnedAt, locale)} suppressHydrationWarning>
          {formatCommentTime(pinnedAt, locale)}
        </time>
      </p>
      {children}
    </div>
  );
}
