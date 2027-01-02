"use client";

import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Clock,
  Eye,
  EyeOff,
  MoreHorizontal,
  Pencil,
  Play,
  Square,
  StickyNote,
  Trash2,
  TriangleAlert,
} from "lucide-react";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";
import type { BlockerPatch, PlanItemView, PlannedPatch, SessionEditPatch, SessionView } from "@/lib/day-plan/types";
import { cn } from "@/lib/utils";
import { DayPlanBlockerDialog } from "./day-plan-blocker-dialog";
import { DayPlanPlannedDialog } from "./day-plan-planned-dialog";
import { DayPlanSessionDialog } from "./day-plan-session-dialog";

type Actions = {
  onStart: () => void;
  onEnd: (sessionId: string) => void;
  onHide: (hidden: boolean) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDone: (done: boolean) => void;
  onNote: (note: string | null) => void;
  onEditSession: (sessionId: string, patch: SessionEditPatch) => void;
  onDeleteSession: (sessionId: string) => void;
  onPlanned: (patch: PlannedPatch) => void;
  onBlock: (patch: BlockerPatch) => void;
  first: boolean;
  last: boolean;
  busy: boolean;
  canStart: boolean;
};

/** One plan item on a compact row. Note editing, sessions, hide, order and removal sit behind its menu. */
export function DayPlanItemRow({ item, timeZone, actions }: { item: PlanItemView; timeZone: string; actions: Actions }) {
  const t = useTranslations("dayPlan");
  const format = useFormatter();
  const running = item.sessions.find((session) => !session.endedAt);
  const [editing, setEditing] = React.useState<SessionView | null>(null);
  const [plannedOpen, setPlannedOpen] = React.useState(false);
  const [blockerOpen, setBlockerOpen] = React.useState(false);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [note, setNote] = React.useState(item.note ?? "");

  const [noteOpen, setNoteOpen] = React.useState(false);
  const [sessionsOpen, setSessionsOpen] = React.useState(false);
  // Set when the menu opens the note field, so closing the menu does not take focus back from it.
  const focusNote = React.useRef(false);
  const noteRef = React.useRef<HTMLInputElement>(null);
  // A session over 12 hours needs correcting, so it is never tucked away.
  const flagged = item.sessions.some((session) => session.flagged);
  const showSessions = item.sessions.length > 0 && (sessionsOpen || flagged);

  React.useEffect(() => setNote(item.note ?? ""), [item.note]);
  React.useEffect(() => {
    if (noteOpen) noteRef.current?.focus();
  }, [noteOpen]);

  const saveNote = () => {
    const value = note.trim();
    if ((item.note ?? "") !== value) actions.onNote(value || null);
    setNoteOpen(false);
  };

  const time = (value: string) => format.dateTime(new Date(value), { hour: "2-digit", minute: "2-digit", timeZone });

  return (
    <li className="flex flex-col gap-2 px-3 py-2.5">
      <div className="flex items-center gap-3">
        {item.carried ? (
          <span aria-hidden="true" className="size-4 shrink-0" />
        ) : (
          <Checkbox
            aria-label={t("markDone")}
            checked={item.status === "done"}
            disabled={actions.busy}
            onCheckedChange={(checked) => actions.onDone(checked === true)}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cn("truncate text-sm font-medium", item.status === "done" && "text-muted-foreground line-through")}>
            {item.source?.href ? (
              <a href={item.source.href} className="outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40">
                {item.source.target}
              </a>
            ) : item.source || item.plainText ? (
              <span>{item.source?.target ?? item.plainText}</span>
            ) : (
              <span className="text-muted-foreground">{t("unavailable")}</span>
            )}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{t(`source.${item.sourceType}`)}</span>
            {item.carried ? <Lozenge tone="neutral">{t("fromDay", { day: item.day })}</Lozenge> : null}
            {item.hidden ? <Lozenge tone="neutral">{t("hidden")}</Lozenge> : null}
            {item.blocked && item.blockerReason ? (
              <span className="flex min-w-0 items-center gap-1 text-destructive">
                <TriangleAlert aria-hidden="true" className="size-3 shrink-0" />
                <span className="truncate">
                  {t("blocked")}: {item.blockerReason}
                </span>
              </span>
            ) : null}
            {item.plannedStartsAt && item.plannedEndedAt ? (
              <span className="flex items-center gap-1 tabular-nums">
                <CalendarClock aria-hidden="true" className="size-3" />
                {t("plannedTime")}
                {": "}
                {time(item.plannedStartsAt)} – {time(item.plannedEndedAt)}
              </span>
            ) : null}
            {item.note && !noteOpen ? (
              <button type="button" className="max-w-full truncate hover:underline" onClick={() => setNoteOpen(true)}>
                {item.note}
              </button>
            ) : null}
            {flagged ? (
              <span className="flex items-center gap-1 text-destructive">
                <TriangleAlert className="size-3" /> {t("flagged")}
              </span>
            ) : null}
          </span>
        </div>
        {running ? (
          <Button type="button" size="sm" variant="secondary" disabled={actions.busy} onClick={() => actions.onEnd(running.id)}>
            <Square className="size-3.5" /> {t("stop")}
          </Button>
        ) : actions.canStart ? (
          <Button type="button" size="sm" variant="secondary" disabled={actions.busy} onClick={actions.onStart}>
            <Play className="size-3.5" /> {t("start")}
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="icon" variant="ghost" aria-label={t("moreActions")}>
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(event) => {
              if (!focusNote.current) return;
              focusNote.current = false;
              event.preventDefault();
              noteRef.current?.focus();
            }}
          >
            <DropdownMenuItem
              disabled={actions.busy}
              onSelect={() => {
                focusNote.current = true;
                setNoteOpen(true);
              }}
            >
              <StickyNote /> {item.note ? t("editNote") : t("addNote")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={actions.busy} onSelect={() => setPlannedOpen(true)}>
              <CalendarClock /> {t("plannedTime")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={actions.busy} onSelect={() => setBlockerOpen(true)}>
              <TriangleAlert /> {item.blocked ? t("clearBlocker") : t("markBlocked")}
            </DropdownMenuItem>
            {item.sessions.length > 0 && !flagged ? (
              <DropdownMenuItem onSelect={() => setSessionsOpen((open) => !open)}>
                <Clock /> {sessionsOpen ? t("hideSessions") : t("showSessions", { count: item.sessions.length })}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem disabled={actions.busy} onSelect={() => actions.onHide(!item.hidden)}>
              {item.hidden ? <Eye /> : <EyeOff />} {item.hidden ? t("show") : t("hide")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={actions.busy || actions.first} onSelect={actions.onMoveUp}>
              <ArrowUp /> {t("moveUp")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={actions.busy || actions.last} onSelect={actions.onMoveDown}>
              <ArrowDown /> {t("moveDown")}
            </DropdownMenuItem>
            {!item.carried ? (
              <DropdownMenuItem
                variant="destructive"
                disabled={actions.busy}
                // Removing drops the recorded time too, so ask first when there is any.
                onSelect={() => (item.sessions.length > 0 ? setConfirmRemove(true) : actions.onRemove())}
              >
                <Trash2 /> {t("remove")}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {noteOpen ? (
        <Input
          ref={noteRef}
          aria-label={t("notePlaceholder")}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          onBlur={saveNote}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          placeholder={t("notePlaceholder")}
          className="h-7 text-xs"
        />
      ) : null}

      {showSessions ? (
        <ul className="flex flex-col gap-1">
          {item.sessions.map((session) => (
            <li key={session.id} className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="tabular-nums">
                {time(session.startedAt)} – {session.endedAt ? time(session.endedAt) : t("running")}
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

      <DayPlanSessionDialog
        timeZone={timeZone}
        session={editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        busy={actions.busy}
        onSave={(patch) => {
          if (editing) actions.onEditSession(editing.id, patch);
          setEditing(null);
        }}
        onDelete={() => {
          if (editing) actions.onDeleteSession(editing.id);
          setEditing(null);
        }}
      />

      <DayPlanPlannedDialog
        timeZone={timeZone}
        item={plannedOpen ? item : null}
        open={plannedOpen}
        onOpenChange={setPlannedOpen}
        busy={actions.busy}
        onSave={(patch) => {
          actions.onPlanned(patch);
          setPlannedOpen(false);
        }}
      />

      <DayPlanBlockerDialog
        item={blockerOpen ? item : null}
        open={blockerOpen}
        onOpenChange={setBlockerOpen}
        busy={actions.busy}
        onSave={(patch) => {
          actions.onBlock(patch);
          setBlockerOpen(false);
        }}
      />
    </li>
  );
}
