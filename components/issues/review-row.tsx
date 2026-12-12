"use client";

import { Check, Copy, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { IssueKey, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Kbd } from "@/components/ui/kbd";
import { Lozenge } from "@/components/ui/lozenge";
import { SnoozeMenu } from "@/components/ui/snooze-menu";
import { cn } from "@/lib/utils";

type ReviewRowIssue = {
  projectKey: string;
  number: number;
  title: string;
  type?: string;
  typeName?: string;
  priority?: Priority;
  /** Pre-formatted context, e.g. the integration/source name. */
  sourceLabel?: string;
  createdLabel?: string;
};

type ReviewRowProps = {
  issue: ReviewRowIssue;
  onAccept?: () => void;
  onDecline?: () => void;
  onDuplicate?: () => void;
  onSnooze?: () => void;
  disabled?: boolean;
  className?: string;
};

/** Triage queue row with accept / decline / duplicate / snooze and key hints (Wave 0). */
function ReviewRow({ issue, onAccept, onDecline, onDuplicate, onSnooze, disabled, className }: ReviewRowProps) {
  const t = useTranslations("wave0.review");
  return (
    <article
      data-slot="review-row"
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2",
        disabled && "opacity-60",
        className,
      )}
    >
      <TypeDot type={issue.type ?? "task"} label={issue.typeName} />
      <IssueKey projectKey={issue.projectKey} number={issue.number} className="shrink-0" />
      <span className="min-w-0 flex-1 basis-48 truncate text-sm">{issue.title}</span>
      {issue.sourceLabel ? (
        <Lozenge className="hidden shrink-0 sm:inline-flex">
          <span className="max-w-32 truncate">{issue.sourceLabel}</span>
        </Lozenge>
      ) : null}
      {issue.createdLabel ? (
        <span className="hidden shrink-0 text-xs whitespace-nowrap text-muted-foreground md:inline">{issue.createdLabel}</span>
      ) : null}
      {issue.priority ? <PriorityIcon priority={issue.priority} className="shrink-0" /> : null}
      <div className="flex flex-wrap items-center gap-1">
        {onAccept ? (
          <span className="flex items-center gap-1">
            <Button type="button" size="sm" disabled={disabled} aria-label={t("acceptHint")} onClick={onAccept}>
              <Check className="size-4" /> {t("accept")}
            </Button>
            <Kbd aria-hidden="true" className="hidden [@media(hover:hover)_and_(pointer:fine)]:inline-flex">
              1
            </Kbd>
          </span>
        ) : null}
        {onDuplicate ? (
          <span className="flex items-center gap-1">
            <Button type="button" variant="secondary" size="sm" disabled={disabled} aria-label={t("duplicateHint")} onClick={onDuplicate}>
              <Copy className="size-4" /> {t("duplicate")}
            </Button>
            <Kbd aria-hidden="true" className="hidden [@media(hover:hover)_and_(pointer:fine)]:inline-flex">
              3
            </Kbd>
          </span>
        ) : null}
        {onDecline ? (
          <span className="flex items-center gap-1">
            <Button type="button" variant="ghost" size="sm" disabled={disabled} aria-label={t("declineHint")} onClick={onDecline}>
              <X className="size-4" /> {t("decline")}
            </Button>
            <Kbd aria-hidden="true" className="hidden [@media(hover:hover)_and_(pointer:fine)]:inline-flex">
              2
            </Kbd>
          </span>
        ) : null}
        {onSnooze ? <SnoozeMenu disabled={disabled} triggerLabel={t("snooze")} onSnooze={onSnooze} /> : null}
      </div>
    </article>
  );
}

export type { ReviewRowIssue, ReviewRowProps };
export { ReviewRow };
