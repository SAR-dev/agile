"use client";

import { Clock, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addWorklogAction, deleteWorklogAction } from "@/app/actions/issues";
import { SummaryList } from "@/components/disclosure/summary-list";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate, todayISO } from "@/lib/format/date";
import type { WorklogView } from "@/lib/issues/worklogs";

function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** Time logged on the issue: entries, total, log-time dialog, per-entry delete. */
export function WorklogsSection({
  workspaceId,
  issueKey,
  worklogs,
  logOpen,
  onLogOpenChange,
}: {
  workspaceId: string;
  issueKey: string;
  worklogs: WorklogView[];
  /** The log-time dialog is owned by the page so Add > Log time can open it while the section is hidden. */
  logOpen: boolean;
  onLogOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("issues");
  const tc = useTranslations("common");
  const locale = useLocale();
  const refresh = useIssueRefresh();
  const open = logOpen;
  const setOpen = onLogOpenChange;
  const [minutes, setMinutes] = React.useState("");
  const [startedOn, setStartedOn] = React.useState(() => todayISO());
  const [comment, setComment] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [minutesError, setMinutesError] = React.useState<string | null>(null);
  const [deletingEntry, setDeletingEntry] = React.useState<WorklogView | null>(null);
  const total = worklogs.reduce((sum, entry) => sum + entry.minutes, 0);

  const submit = async () => {
    if (busy) return;
    const parsed = Number.parseInt(minutes, 10);
    if (!Number.isFinite(parsed) || parsed < 1) return;
    setBusy(true);
    try {
      const result = await addWorklogAction({ workspaceId, key: issueKey, minutes: parsed, startedOn, comment: comment.trim() });
      if (!result.ok) {
        const fieldError = result.error.fields?.minutes;
        if (fieldError) {
          setMinutesError(fieldError);
          setTimeout(() => document.getElementById("worklog-minutes")?.focus(), 0);
        } else {
          toast.error(result.error.message);
        }
        return;
      }
      toast.success(t("worklogAdded"));
      setOpen(false);
      setMinutes("");
      setMinutesError(null);
      setComment("");
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (worklog: WorklogView) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await deleteWorklogAction({ workspaceId, key: issueKey, worklogId: worklog.id });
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
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex flex-wrap items-center gap-x-1.5 text-base font-semibold">
            <Clock className="size-4" /> {t("timeTracking")}
            <span className="text-xs font-normal text-muted-foreground">
              · {t("timeSpentSummary", { time: formatMinutes(total), count: worklogs.length })}
            </span>
          </h2>
          <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
            {t("logTime")}
          </Button>
        </div>
        <SummaryList
          items={worklogs}
          getKey={(entry) => entry.id}
          className="overflow-hidden rounded-lg border border-border bg-card"
          renderItem={(entry) => (
            <div className="flex items-center gap-2.5 border-b border-border px-3 py-2">
              <UserAvatar id={entry.userId} name={entry.userName} src={entry.userAvatarUrl} className="size-6 shrink-0" />
              <div className="min-w-0 flex-1">
                <span className="text-sm font-medium">{entry.userName || tc("unknown")}</span>{" "}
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

  // Empty means hidden: only the dialogs stay mounted so Add > Log time can open them.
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

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && busy) return;
          setOpen(nextOpen);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("logTime")}</DialogTitle>
            <DialogDescription>{t("logTimeHint", { key: issueKey })}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="worklog-minutes">{t("worklogMinutes")}</Label>
              <Input
                id="worklog-minutes"
                type="number"
                min={1}
                max={60000}
                inputMode="numeric"
                disabled={busy}
                aria-invalid={minutesError ? true : undefined}
                aria-describedby={minutesError ? "worklog-minutes-error" : undefined}
                value={minutes}
                onChange={(event) => {
                  setMinutes(event.target.value);
                  setMinutesError(null);
                }}
              />
              <p id="worklog-minutes-error" role={minutesError ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                {minutesError ?? ""}
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="worklog-date">{t("worklogDate")}</Label>
              <Input
                id="worklog-date"
                type="date"
                value={startedOn}
                disabled={busy}
                onChange={(event) => setStartedOn(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="worklog-comment">{t("worklogComment")}</Label>
              <Input id="worklog-comment" value={comment} disabled={busy} onChange={(event) => setComment(event.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="button" disabled={busy || !minutes.trim()} aria-busy={busy || undefined} onClick={() => void submit()}>
              {t("logTime")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
