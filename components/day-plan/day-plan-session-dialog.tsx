"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fromZonedInput, toZonedInput } from "@/lib/day-plan/time";
import type { SessionView } from "@/lib/day-plan/types";

/** Edits (or deletes) one work session: the times are the person's own local clock. */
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
  onSave: (startedAt: Date, endedAt: Date | null) => void;
  onDelete: () => void;
  busy: boolean;
  /** The times are read and written on this zone's clock, like the rest of the page. */
  timeZone: string;
}) {
  const t = useTranslations("dayPlan");
  const [start, setStart] = React.useState("");
  const [end, setEnd] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);

  React.useEffect(() => {
    if (!session || !open) return;
    setStart(toZonedInput(new Date(session.startedAt), timeZone));
    setEnd(session.endedAt ? toZonedInput(new Date(session.endedAt), timeZone) : "");
    setInvalid(false);
  }, [session, open, timeZone]);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    // The inputs stop at minutes: an untouched field keeps its exact instant.
    const read = (value: string, original: string | null | undefined) =>
      original && value === toZonedInput(new Date(original), timeZone) ? new Date(original) : fromZonedInput(value, timeZone);
    const startedAt = read(start, session?.startedAt);
    const endedAt = end ? read(end, session?.endedAt) : null;
    if (Number.isNaN(startedAt.getTime()) || (endedAt && (Number.isNaN(endedAt.getTime()) || endedAt <= startedAt))) {
      setInvalid(true);
      return;
    }
    onSave(startedAt, endedAt);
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
            <Input id="session-start" type="datetime-local" value={start} onChange={(event) => setStart(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="session-end" className="text-xs font-medium">
              {t("sessionDialog.endedAt")}
            </Label>
            <Input id="session-end" type="datetime-local" value={end} onChange={(event) => setEnd(event.target.value)} />
            <p className="text-xs text-muted-foreground">{t("sessionDialog.endedHint")}</p>
          </div>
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
