"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { acknowledgeMyDayNoticeAction } from "@/app/actions/my-day";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Shown before the first item or timer (from any entry point) and until it is
 * confirmed: whatever is added to My day is visible to the whole workspace.
 * It cannot be dismissed without confirming.
 */
export function MyDayNoticeDialog({ open, onConfirmed }: { open: boolean; onConfirmed: () => void }) {
  const t = useTranslations("myDay");
  const [busy, setBusy] = React.useState(false);
  const confirm = async () => {
    setBusy(true);
    try {
      const result = await acknowledgeMyDayNoticeAction({});
      if (result.ok) onConfirmed();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && undefined}>
      <DialogContent className="sm:max-w-md" onEscapeKeyDown={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{t("notice.title")}</DialogTitle>
          <DialogDescription>{t("notice.body")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" disabled={busy} onClick={() => void confirm()}>
            {t("notice.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
