"use client";

import { Clock, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addWorklogAction, deleteWorklogAction } from "@/app/actions/issues";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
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
export function WorklogsSection({ workspaceId, issueKey, worklogs }: { workspaceId: string; issueKey: string; worklogs: WorklogView[] }) {
  const t = useTranslations("issues");
  const tc = useTranslations("common");
  const locale = useLocale();
  const refresh = useIssueRefresh();
  const [open, setOpen] = React.useState(false);
  const [minutes, setMinutes] = React.useState("");
  const [startedOn, setStartedOn] = React.useState(() => todayISO());
  const [comment, setComment] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const total = worklogs.reduce((sum, entry) => sum + entry.minutes, 0);

  const submit = async () => {
    const parsed = Number.parseInt(minutes, 10);
    if (!Number.isFinite(parsed) || parsed < 1) return;
    setBusy(true);
    const result = await addWorklogAction({ workspaceId, key: issueKey, minutes: parsed, startedOn, comment: comment.trim() });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.fields?.minutes ?? result.error.message);
      return;
    }
    toast.success(t("worklogAdded"));
    setOpen(false);
    setMinutes("");
    setComment("");
    refresh();
  };

  const remove = async (worklog: WorklogView) => {
    const result = await deleteWorklogAction({ workspaceId, key: issueKey, worklogId: worklog.id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("worklogDeleted"));
    refresh();
  };

  return (
    <section className="flex flex-col gap-2" aria-label={t("timeTracking")}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-base font-semibold">
          <Clock className="size-4" /> {t("timeTracking")}
          {worklogs.length > 0 ? (
            <span className="text-xs font-normal text-muted-foreground">· {t("timeSpentTotal", { time: formatMinutes(total) })}</span>
          ) : null}
        </h2>
        <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
          {t("logTime")}
        </Button>
      </div>

      {worklogs.length === 0 ? (
        <EmptyState title={t("noWorklogs")} />
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-lg border border-border bg-card">
          {worklogs.map((entry) => (
            <li key={entry.id} className="flex items-center gap-2.5 border-b border-border px-3 py-2 last:border-b-0">
              <UserAvatar id={entry.userId} name={entry.userName} className="size-6 shrink-0" />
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
                  aria-label={t("deleteWorklog")}
                  onClick={() => void remove(entry)}
                  className="shrink-0"
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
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
                value={minutes}
                onChange={(event) => setMinutes(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="worklog-date">{t("worklogDate")}</Label>
              <Input id="worklog-date" type="date" value={startedOn} onChange={(event) => setStartedOn(event.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="worklog-comment">{t("worklogComment")}</Label>
              <Input id="worklog-comment" value={comment} onChange={(event) => setComment(event.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="button" disabled={busy || !minutes.trim()} onClick={() => void submit()}>
              {t("logTime")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
