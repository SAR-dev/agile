"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BlockerPatch, PlanItemView } from "@/lib/day-plan/types";

/**
 * Sets (or clears) an item's team-visible blocker: a short reason the team
 * can see, unlike the private note. Clearing drops the reason entirely.
 */
export function DayPlanBlockerDialog({
  item,
  open,
  onOpenChange,
  onSave,
  busy,
}: {
  item: PlanItemView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (patch: BlockerPatch) => void;
  busy: boolean;
}) {
  const t = useTranslations("dayPlan");
  const [reason, setReason] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);

  React.useEffect(() => {
    if (!item || !open) return;
    setReason(item.blockerReason ?? "");
    setInvalid(false);
  }, [item, open]);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 1 || trimmed.length > 200) {
      setInvalid(true);
      return;
    }
    onSave({ blocked: true, blockerReason: trimmed });
  };

  const clear = () => {
    if (!item?.blocked) return;
    onSave({ blocked: false, blockerReason: null });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("blockerDialog.title")}</DialogTitle>
          <DialogDescription>{t("blockerDialog.description")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="blocker-reason" className="text-xs font-medium">
              {t("blockerDialog.reasonLabel")}
            </Label>
            <Input
              id="blocker-reason"
              value={reason}
              maxLength={200}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t("blockerDialog.placeholder")}
            />
          </div>
          {invalid ? (
            <p role="alert" className="text-xs text-destructive">
              {t("blockerDialog.invalid")}
            </p>
          ) : null}
          <DialogFooter className="gap-2 sm:justify-between">
            <Button type="button" variant="secondary" disabled={busy || !item?.blocked} onClick={clear}>
              {t("blockerDialog.clear")}
            </Button>
            <span className="flex gap-2">
              <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
                {t("blockerDialog.cancel")}
              </Button>
              <Button type="submit" disabled={busy}>
                {t("blockerDialog.save")}
              </Button>
            </span>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
