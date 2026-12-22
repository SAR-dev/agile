"use client";

import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Play, Square, Trash2, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";
import type { PlanItemView, SessionView } from "@/lib/my-day/types";
import { cn } from "@/lib/utils";
import { formatDuration, useTick } from "./duration";
import { MyDaySessionDialog } from "./my-day-session-dialog";

type Actions = {
  onStart: () => void;
  onEnd: (sessionId: string) => void;
  onHide: (hidden: boolean) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDone: (done: boolean) => void;
  onNote: (note: string | null) => void;
  onEditSession: (sessionId: string, startedAt: Date, endedAt: Date | null) => void;
  onDeleteSession: (sessionId: string) => void;
  first: boolean;
  last: boolean;
  busy: boolean;
  canStart: boolean;
};

/** One plan item: its source, hide state, note, sessions with start/end, and the edit/delete of each session. */
export function MyDayItemRow({ item, timeZone, actions }: { item: PlanItemView; timeZone: string; actions: Actions }) {
  const t = useTranslations("myDay");
  const format = useFormatter();
  const running = item.sessions.find((session) => !session.endedAt);
  const now = useTick(Boolean(running));
  const [editing, setEditing] = React.useState<SessionView | null>(null);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [note, setNote] = React.useState(item.note ?? "");

  React.useEffect(() => setNote(item.note ?? ""), [item.note]);

  const runningSeconds = running ? Math.min(Math.max(0, Math.round((now - Date.parse(running.startedAt)) / 1000)), 12 * 60 * 60) : 0;
  const saveNote = () => {
    const value = note.trim();
    if ((item.note ?? "") !== value) actions.onNote(value || null);
  };

  const time = (value: string) => format.dateTime(new Date(value), { hour: "2-digit", minute: "2-digit", timeZone });

  return (
    <li className="flex flex-col gap-2 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        {!item.carried ? (
          <Checkbox
            aria-label={t("markDone")}
            checked={item.status === "done"}
            disabled={actions.busy}
            onCheckedChange={(checked) => actions.onDone(checked === true)}
          />
        ) : null}
        <span className={cn("min-w-0 flex-1 truncate text-sm font-medium", item.status === "done" && "text-muted-foreground line-through")}>
          {item.source ? (
            <a href={item.source.href} className="outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40">
              {item.source.target}
            </a>
          ) : (
            <span className="text-muted-foreground">{t("unavailable")}</span>
          )}
        </span>
        {item.carried ? <Lozenge tone="neutral">{t("fromDay", { day: item.day })}</Lozenge> : null}
        {item.hidden ? <Lozenge tone="neutral">{t("hidden")}</Lozenge> : null}
        {item.seconds > 0 ? <span className="text-xs text-muted-foreground tabular-nums">{formatDuration(item.seconds)}</span> : null}
        {running ? (
          <Button type="button" size="sm" variant="secondary" disabled={actions.busy} onClick={() => actions.onEnd(running.id)}>
            <Square className="size-3.5" /> {t("end")} <span suppressHydrationWarning>{formatDuration(runningSeconds)}</span>
          </Button>
        ) : actions.canStart ? (
          <Button type="button" size="sm" variant="secondary" disabled={actions.busy} onClick={actions.onStart}>
            <Play className="size-3.5" /> {t("start")}
          </Button>
        ) : null}
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={item.hidden ? t("show") : t("hide")}
          title={item.hidden ? t("show") : t("hide")}
          disabled={actions.busy}
          onClick={() => actions.onHide(!item.hidden)}
        >
          {item.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={t("moveUp")}
          disabled={actions.busy || actions.first}
          onClick={actions.onMoveUp}
        >
          <ArrowUp className="size-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={t("moveDown")}
          disabled={actions.busy || actions.last}
          onClick={actions.onMoveDown}
        >
          <ArrowDown className="size-4" />
        </Button>
        {!item.carried ? (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t("remove")}
            disabled={actions.busy}
            // Removing drops the recorded time too, so ask first when there is any.
            onClick={() => (item.sessions.length > 0 ? setConfirmRemove(true) : actions.onRemove())}
          >
            <Trash2 className="size-4" />
          </Button>
        ) : null}
      </div>

      <Input
        value={note}
        onChange={(event) => setNote(event.target.value)}
        onBlur={saveNote}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        placeholder={t("notePlaceholder")}
        className="h-7 text-xs"
      />

      {item.sessions.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {item.sessions.map((session) => (
            <li key={session.id} className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="tabular-nums">
                {time(session.startedAt)} – {session.endedAt ? time(session.endedAt) : t("running")}
              </span>
              <span className="tabular-nums" suppressHydrationWarning>
                {formatDuration(session.endedAt ? session.seconds : runningSeconds)}
              </span>
              {session.flagged ? (
                <span className="flex items-center gap-1 text-destructive">
                  <TriangleAlert className="size-3" /> {t("flagged")}
                </span>
              ) : null}
              <span className="ml-auto flex items-center gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-6"
                  aria-label={t("editSession")}
                  onClick={() => setEditing(session)}
                >
                  <Pencil className="size-3" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("removeDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("removeDialog.body")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("removeDialog.cancel")}</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={actions.onRemove}>
              {t("remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <MyDaySessionDialog
        timeZone={timeZone}
        session={editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        busy={actions.busy}
        onSave={(startedAt, endedAt) => {
          if (editing) actions.onEditSession(editing.id, startedAt, endedAt);
          setEditing(null);
        }}
        onDelete={() => {
          if (editing) actions.onDeleteSession(editing.id);
          setEditing(null);
        }}
      />
    </li>
  );
}
