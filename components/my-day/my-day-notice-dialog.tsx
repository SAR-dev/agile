"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { acknowledgeMyDayNoticeAction } from "@/app/actions/my-day";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Shown before the first item or timer (from any entry point) and until it is
 * confirmed: whatever is added to My day is visible to the whole workspace.
 * Declining (button or Escape) adds nothing.
 */
export function MyDayNoticeDialog({ open, onConfirmed, onCancel }: { open: boolean; onConfirmed: () => void; onCancel: () => void }) {
  const t = useTranslations("myDay");
  const [busy, setBusy] = React.useState(false);
  const confirm = async () => {
    setBusy(true);
    try {
      const result = await acknowledgeMyDayNoticeAction({});
      if (result.ok) onConfirmed();
      else toast.error(result.error.message);
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onCancel()}>
      <DialogContent className="sm:max-w-md" showClose={false} onPointerDownOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{t("notice.title")}</DialogTitle>
          <DialogDescription>{t("notice.body")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
            {t("notice.cancel")}
          </Button>
          <Button type="button" disabled={busy} onClick={() => void confirm()}>
            {t("notice.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
