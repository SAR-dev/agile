"use client";

import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addWorklogAction, deleteWorklogAction } from "@/app/actions/tickets";
import { SummaryList } from "@/components/disclosure/summary-list";
import { PersonLink } from "@/components/people/person-link";
import { useTicketRefresh } from "@/components/tickets/ticket-refresh";
import { WorklogForm } from "@/components/tickets/worklog-form";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { formatDate, todayISO } from "@/lib/format/date";
import { formatMinutes } from "@/lib/format/duration";
import { parseDuration } from "@/lib/format/parse-duration";
import type { WorklogView } from "@/lib/tickets/worklogs";

export { formatMinutes };

/** Time logged on the ticket: total, entries with per-entry delete, and the inline log-time form. */
export function WorklogsSection({
  workspaceId,
  ticketKey,
  worklogs,
  adding,
  onClose,
}: {
  workspaceId: string;
  ticketKey: string;
  worklogs: WorklogView[];
  adding: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("tickets");
  const tc = useTranslations("common");
  const locale = useLocale();
  const refresh = useTicketRefresh();
  const [minutes, setMinutes] = React.useState("");
  const [startedOn, setStartedOn] = React.useState(() => todayISO());
  const [comment, setComment] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [minutesError, setMinutesError] = React.useState<string | null>(null);
  const minutesRef = React.useRef<HTMLInputElement>(null);
  const [deletingEntry, setDeletingEntry] = React.useState<WorklogView | null>(null);
  const total = worklogs.reduce((sum, entry) => sum + entry.minutes, 0);

  const submit = async () => {
    if (busy) return;
    const parsed = parseDuration(minutes);
    if (parsed === null || parsed < 1) {
      setMinutesError(t("worklogFormat"));
      return;
    }
    setBusy(true);
    try {
      const result = await addWorklogAction({ workspaceId, key: ticketKey, minutes: parsed, startedOn, comment: comment.trim() });
      if (!result.ok) {
        const fieldError = result.error.fields?.minutes;
        if (fieldError) {
          setMinutesError(fieldError);
          // The field is disabled while busy: wait for the re-render that enables it, then focus it.
          window.requestAnimationFrame(() => minutesRef.current?.focus());
        } else {
          toast.error(result.error.message);
        }
        return;
      }
      toast.success(t("worklogAdded"));
      setMinutes("");
      setMinutesError(null);
      setComment("");
      refresh();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (worklog: WorklogView) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await deleteWorklogAction({ workspaceId, key: ticketKey, worklogId: worklog.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeletingEntry(null);
      toast.success(t("worklogDeleted"));
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const entries =
    worklogs.length > 0 ? (
      <>
        <p className="text-xs text-muted-foreground">{t("timeSpentSummary", { time: formatMinutes(total), count: worklogs.length })}</p>
        <SummaryList
          items={worklogs}
          getKey={(entry) => entry.id}
          className="overflow-hidden rounded-lg border border-border bg-card"
          renderItem={(entry) => (
            <div className="flex items-center gap-2.5 border-b border-border px-3 py-2">
              <PersonLink id={entry.userId} className="shrink-0">
                <UserAvatar id={entry.userId} name={entry.userName} src={entry.userAvatarUrl} className="size-6 shrink-0" />
              </PersonLink>
              <div className="min-w-0 flex-1">
                <PersonLink id={entry.userId} className="">
                  <span className="text-sm font-medium">{entry.userName || tc("unknown")}</span>
                </PersonLink>{" "}
                <span className="text-xs text-muted-foreground">{formatDate(entry.startedOn, locale)}</span>
                {entry.comment ? <span className="block truncate text-xs text-muted-foreground">{entry.comment}</span> : null}
              </div>
              <span className="shrink-0 font-mono text-xs tabular-nums">{formatMinutes(entry.minutes)}</span>
              {entry.canDelete ? (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={busy}
                  aria-label={t("deleteWorklog")}
                  className="shrink-0"
                  onClick={() => setDeletingEntry(entry)}
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </div>
          )}
        />
      </>
    ) : null;

  return (
    <>
      {entries ? (
        <section className="flex flex-col gap-2" aria-label={t("timeTracking")}>
          {entries}
        </section>
      ) : null}

      <AlertDialog
        open={deletingEntry !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && busy) return;
          if (!nextOpen) setDeletingEntry(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteWorklogTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteWorklogBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deletingEntry) void remove(deletingEntry);
              }}
            >
              {t("deleteWorklog")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {adding ? (
        <div data-add-form className={entries ? "mt-2" : undefined}>
          <WorklogForm
            compact
            onCancel={() => {
              setMinutes("");
              setComment("");
              setMinutesError(null);
              onClose();
            }}
            ticketKey={ticketKey}
            minutes={minutes}
            startedOn={startedOn}
            comment={comment}
            minutesError={minutesError}
            minutesRef={minutesRef}
            busy={busy}
            onMinutesChange={(value) => {
              setMinutes(value);
              setMinutesError(null);
            }}
            onStartedOnChange={setStartedOn}
            onCommentChange={setComment}
            onSubmit={() => void submit()}
          />
        </div>
      ) : null}
    </>
  );
}
