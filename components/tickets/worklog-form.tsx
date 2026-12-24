"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type WorklogFormProps = {
  ticketKey: string;
  minutes: string;
  startedOn: string;
  comment: string;
  /** Server field error for the minutes input. */
  minutesError: string | null;
  busy: boolean;
  onMinutesChange: (value: string) => void;
  onStartedOnChange: (value: string) => void;
  onCommentChange: (value: string) => void;
  onSubmit: () => void;
  /** Omitted inline; the dialog passes its close. */
  onCancel?: () => void;
  /** Lets the caller move focus to the minutes field (for example after a server error on it). */
  minutesRef?: React.Ref<HTMLInputElement>;
  className?: string;
  /** The in-page layout: no hint line and small buttons. */
  compact?: boolean;
};

/**
 * The log-time fields and actions without a dialog around them, so the ticket
 * page can show the same form inline in the Time tracking section. Ids come
 * from `useId`, so two copies never collide.
 */
export function WorklogForm({
  ticketKey,
  minutes,
  startedOn,
  comment,
  minutesError,
  busy,
  onMinutesChange,
  onStartedOnChange,
  onCommentChange,
  onSubmit,
  onCancel,
  minutesRef,
  className,
  compact,
}: WorklogFormProps) {
  const t = useTranslations("tickets");
  const id = React.useId();
  const minutesId = `${id}-minutes`;
  const dateId = `${id}-date`;
  const commentId = `${id}-comment`;
  const errorId = `${id}-minutes-error`;

  return (
    <form
      data-slot="worklog-form"
      className={cn("flex flex-col gap-3", className)}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {compact ? null : <p className="text-sm text-muted-foreground">{t("logTimeHint", { key: ticketKey })}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid content-start gap-1.5">
          <Label htmlFor={minutesId}>{t("worklogMinutes")}</Label>
          <Input
            ref={minutesRef}
            id={minutesId}
            type="text"
            placeholder={t("worklogMinutesPlaceholder")}
            autoComplete="off"
            disabled={busy}
            aria-invalid={minutesError ? true : undefined}
            aria-describedby={minutesError ? errorId : undefined}
            value={minutes}
            onChange={(event) => onMinutesChange(event.target.value)}
          />
          {minutesError ? (
            <p id={errorId} role="alert" className="text-xs text-destructive">
              {minutesError}
            </p>
          ) : null}
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor={dateId}>{t("worklogDate")}</Label>
          <Input id={dateId} type="date" value={startedOn} disabled={busy} onChange={(event) => onStartedOnChange(event.target.value)} />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={commentId}>{t("worklogComment")}</Label>
        <Input id={commentId} value={comment} disabled={busy} onChange={(event) => onCommentChange(event.target.value)} />
      </div>
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button
            type="button"
            variant={compact ? "ghost" : "secondary"}
            size={compact ? "sm" : "default"}
            disabled={busy}
            onClick={onCancel}
          >
            {t("cancel")}
          </Button>
        ) : null}
        <Button type="submit" size={compact ? "sm" : "default"} disabled={busy || !minutes.trim()} aria-busy={busy || undefined}>
          {t("logTime")}
        </Button>
      </div>
    </form>
  );
}
