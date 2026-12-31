"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fromZonedInput, toZonedInput } from "@/lib/day-plan/time";
import type { SessionEditPatch, SessionView } from "@/lib/day-plan/types";

/**
 * Edits (or deletes) one work session: the times are the person's own local
 * clock, in 30-minute steps. Only a field actually changed is saved, so the
 * other stored time keeps its exact instant.
 */
export function DayPlanSessionDialog({
  session,
  open,
  onOpenChange,
  onSave,
  onDelete,
  busy,
  timeZone,
}: {
  session: SessionView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (patch: SessionEditPatch) => void;
  onDelete: () => void;
  busy: boolean;
  /** The times are read and written on this zone's clock, like the rest of the page. */
  timeZone: string;
}) {
  const t = useTranslations("dayPlan");
  const [start, setStart] = React.useState("");
  const [end, setEnd] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);

  const originalStart = session ? toZonedInput(new Date(session.startedAt), timeZone) : "";
  const originalEnd = session?.endedAt ? toZonedInput(new Date(session.endedAt), timeZone) : "";

  React.useEffect(() => {
    if (!session || !open) return;
    setStart(toZonedInput(new Date(session.startedAt), timeZone));
    setEnd(session.endedAt ? toZonedInput(new Date(session.endedAt), timeZone) : "");
    setInvalid(false);
  }, [session, open, timeZone]);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!session) return;
    const patch: SessionEditPatch = {};
    if (start !== originalStart) patch.startedAt = fromZonedInput(start, timeZone);
    if (end !== originalEnd) patch.endedAt = end ? fromZonedInput(end, timeZone) : null;
    const startedAt = patch.startedAt ?? new Date(session.startedAt);
    const changedEnd = "endedAt" in patch ? patch.endedAt : undefined;
    const endedAt: Date | null = changedEnd === undefined ? (session.endedAt ? new Date(session.endedAt) : null) : changedEnd;
    if (Number.isNaN(startedAt.getTime()) || (endedAt !== null && (Number.isNaN(endedAt.getTime()) || endedAt <= startedAt))) {
      setInvalid(true);
      return;
    }
    // Nothing changed: close without saving anything.
    if (patch.startedAt === undefined && !("endedAt" in patch)) {
      onOpenChange(false);
      return;
    }
    onSave(patch);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("sessionDialog.title")}</DialogTitle>
          <DialogDescription>{t("sessionDialog.description")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="session-start" className="text-xs font-medium">
              {t("sessionDialog.startedAt")}
            </Label>
            <Input id="session-start" type="datetime-local" step={1800} value={start} onChange={(event) => setStart(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="session-end" className="text-xs font-medium">
              {t("sessionDialog.endedAt")}
            </Label>
            <Input id="session-end" type="datetime-local" step={1800} value={end} onChange={(event) => setEnd(event.target.value)} />
            <p className="text-xs text-muted-foreground">{t("sessionDialog.endedHint")}</p>
          </div>
          <p className="text-xs text-muted-foreground">{t("sessionDialog.stepHint")}</p>
          {invalid ? (
            <p role="alert" className="text-xs text-destructive">
              {t("sessionDialog.invalid")}
            </p>
          ) : null}
          <DialogFooter className="gap-2">
            <Button type="button" variant="destructive" disabled={busy} onClick={onDelete}>
              {t("sessionDialog.delete")}
            </Button>
            <Button type="submit" disabled={busy}>
              {t("sessionDialog.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
