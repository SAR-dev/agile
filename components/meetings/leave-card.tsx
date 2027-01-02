"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addLeaveAction, removeLeaveAction } from "@/app/actions/people";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionResult } from "@/lib/action-result";
import { formatDate } from "@/lib/format/date";
import type { LeaveView } from "@/lib/people/leave";

/** The viewer's own current and coming leave, with a form to add more. */
export function LeaveCard({ workspaceId, entries }: { workspaceId: string; entries: LeaveView[] }) {
  const t = useTranslations("meetings");
  const locale = useLocale();
  const router = useRouter();
  const [startsOn, setStartsOn] = React.useState("");
  const [endsOn, setEndsOn] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const run = async (action: () => Promise<ActionResult<null>>, done?: () => void) => {
    setBusy(true);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      done?.();
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setBusy(false);
    }
  };
  const day = (value: string) => formatDate(value, locale, "UTC");
  const range = (entry: LeaveView) =>
    entry.startsOn === entry.endsOn ? day(entry.startsOn) : `${day(entry.startsOn)} – ${day(entry.endsOn)}`;

  return (
    <section aria-label={t("people.myLeave")} className="grid gap-3 rounded-lg border border-border bg-card p-3" data-slot="leave-card">
      <h2 className="text-sm font-semibold">{t("people.myLeave")}</h2>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(
            () => addLeaveAction({ workspaceId, startsOn, endsOn: endsOn || startsOn }),
            () => {
              setStartsOn("");
              setEndsOn("");
            },
          );
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="leave-start">{t("people.from")}</Label>
          <Input id="leave-start" type="date" required className="w-40" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="leave-end">{t("people.to")}</Label>
          <Input id="leave-end" type="date" className="w-40" min={startsOn} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
        </div>
        <Button type="submit" variant="secondary" disabled={busy || !startsOn}>
          {t("people.addLeave")}
        </Button>
      </form>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("people.noLeave")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {entries.map((entry) => (
            <li key={entry.id} className="flex h-9 items-center gap-2 text-sm">
              <span className="flex-1">{range(entry)}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("people.removeLeave", { range: range(entry) })}
                disabled={busy}
                onClick={() => void run(() => removeLeaveAction({ workspaceId, leaveId: entry.id }))}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
