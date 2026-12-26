"use client";

import { Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { formatDateTime } from "@/lib/format/date";
import { formatCommentTime } from "./comment-time";

/** "Closed by <name> · <time>" on a closed thread. The name is missing once that account is deleted. */
export function ClosedByLine({ name, closedAt }: { name?: string | null; closedAt: string }) {
  const t = useTranslations("tickets");
  const locale = useLocale();
  return (
    <p data-slot="closed-by" className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      <Check className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{name ? t("closedBy", { name }) : t("closedByUnknown")}</span>
      <span aria-hidden="true">·</span>
      <time dateTime={closedAt} title={formatDateTime(closedAt, locale)} suppressHydrationWarning>
        {formatCommentTime(closedAt, locale)}
      </time>
    </p>
  );
}
