"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SessionView } from "@/lib/my-day/types";
import { toLocalInput } from "./duration";

/** Edits (or deletes) one work session: the times are the person's own local clock. */
export function MyDaySessionDialog({
  session,
  open,
  onOpenChange,
  onSave,
  onDelete,
  busy,
}: {
  session: SessionView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (startedAt: Date, endedAt: Date | null) => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const t = useTranslations("myDay");
  const [start, setStart] = React.useState("");
  const [end, setEnd] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);

  React.useEffect(() => {
    if (!session || !open) return;
    setStart(toLocalInput(session.startedAt));
    setEnd(session.endedAt ? toLocalInput(session.endedAt) : "");
    setInvalid(false);
  }, [session, open]);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const startedAt = new Date(start);
    const endedAt = end ? new Date(end) : null;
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
