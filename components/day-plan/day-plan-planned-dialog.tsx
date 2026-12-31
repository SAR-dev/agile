"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fromZonedInput, toZonedInput } from "@/lib/day-plan/time";
import type { PlanItemView, PlannedPatch } from "@/lib/day-plan/types";

/**
 * Sets (or clears) an item's optional planned time: a real start and end in
 * 30-minute steps on the page's clock, shared with the team as instants.
 */
export function DayPlanPlannedDialog({
  item,
  open,
  onOpenChange,
  onSave,
  busy,
  timeZone,
}: {
  item: PlanItemView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (patch: PlannedPatch) => void;
  busy: boolean;
  /** The times are read and written on this zone's clock, like the rest of the page. */
  timeZone: string;
}) {
  const t = useTranslations("dayPlan");
  const [start, setStart] = React.useState("");
  const [end, setEnd] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);

  const originalStart = item?.plannedStartsAt ? toZonedInput(new Date(item.plannedStartsAt), timeZone) : item ? `${item.day}T09:00` : "";
  const originalEnd = item?.plannedEndedAt ? toZonedInput(new Date(item.plannedEndedAt), timeZone) : item ? `${item.day}T10:00` : "";

  React.useEffect(() => {
    if (!item || !open) return;
    setStart(item.plannedStartsAt ? toZonedInput(new Date(item.plannedStartsAt), timeZone) : `${item.day}T09:00`);
    setEnd(item.plannedEndedAt ? toZonedInput(new Date(item.plannedEndedAt), timeZone) : `${item.day}T10:00`);
    setInvalid(false);
  }, [item, open, timeZone]);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!item) return;
    if (start === originalStart && end === originalEnd) {
      onOpenChange(false);
      return;
    }
    const plannedStartsAt = start ? fromZonedInput(start, timeZone) : null;
    const plannedEndedAt = end ? fromZonedInput(end, timeZone) : null;
    if (
      !plannedStartsAt ||
      !plannedEndedAt ||
      Number.isNaN(plannedStartsAt.getTime()) ||
      Number.isNaN(plannedEndedAt.getTime()) ||
      plannedEndedAt <= plannedStartsAt
    ) {
      setInvalid(true);
      return;
    }
    onSave({ plannedStartsAt, plannedEndedAt });
  };

  const clear = () => {
    if (!item?.plannedStartsAt) return;
    onSave({ plannedStartsAt: null, plannedEndedAt: null });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("plannedDialog.title")}</DialogTitle>
          <DialogDescription>{t("plannedDialog.description")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="planned-start" className="text-xs font-medium">
              {t("plannedDialog.startsAt")}
            </Label>
            <Input id="planned-start" type="datetime-local" step={1800} value={start} onChange={(event) => setStart(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="planned-end" className="text-xs font-medium">
              {t("plannedDialog.endsAt")}
            </Label>
            <Input id="planned-end" type="datetime-local" step={1800} value={end} onChange={(event) => setEnd(event.target.value)} />
          </div>
          <p className="text-xs text-muted-foreground">{t("plannedDialog.stepHint")}</p>
          {invalid ? (
            <p role="alert" className="text-xs text-destructive">
              {t("plannedDialog.invalid")}
            </p>
          ) : null}
          <DialogFooter className="gap-2 sm:justify-between">
            <Button type="button" variant="secondary" disabled={busy || !item?.plannedStartsAt} onClick={clear}>
              {t("plannedDialog.clear")}
            </Button>
            <span className="flex gap-2">
              <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
                {t("plannedDialog.cancel")}
              </Button>
              <Button type="submit" disabled={busy}>
                {t("plannedDialog.save")}
              </Button>
            </span>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
