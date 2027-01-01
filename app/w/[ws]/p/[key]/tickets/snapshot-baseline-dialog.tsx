"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { createBaselineAction } from "@/app/actions/tickets";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isSubmitEnter } from "@/lib/client/enter-submit";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  projectKey: string;
  /** The filter state the snapshot captures. */
  params: Record<string, string>;
};

/** Names and saves a baseline of the current filters (Snapshot baseline). */
export function SnapshotBaselineDialog({ open, onOpenChange, workspaceId, projectKey, params }: Props) {
  const t = useTranslations("ticketsPage");
  const ti = useTranslations("tickets");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  const createSnapshot = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const result = await createBaselineAction({ workspaceId, projectKey, name: name.trim(), params });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      onOpenChange(false);
      setName("");
      toast.success(t("baselineCreated", { name: result.data.name, count: result.data.itemCount }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && saving) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("snapshotBaseline")}</DialogTitle>
          <DialogDescription>{t("snapshotBaselineHint")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="baseline-name">{t("baselineName")}</Label>
          <Input
            id="baseline-name"
            value={name}
            maxLength={80}
            disabled={saving}
            placeholder={t("baselineNamePlaceholder")}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (isSubmitEnter(event) && name.trim()) void createSnapshot();
            }}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={saving} onClick={() => onOpenChange(false)}>
            {ti("cancel")}
          </Button>
          <Button type="button" disabled={saving || !name.trim()} aria-busy={saving || undefined} onClick={() => void createSnapshot()}>
            {t("snapshotBaseline")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
