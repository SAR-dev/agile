"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { WorkflowImpact } from "@/lib/workspaces/workflow-mapping";

/** Asks where tickets should go when a workflow change leaves their status out. */
export function StatusMappingDialog({
  impact,
  statuses,
  busy,
  onConfirm,
  onCancel,
}: {
  impact: WorkflowImpact;
  statuses: { id: string; name: string }[];
  busy: boolean;
  onConfirm: (mapping: Record<string, string>) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("workflows");
  const [mapping, setMapping] = React.useState<Record<string, string>>({});
  const name = (id: string) => statuses.find((status) => status.id === id)?.name ?? "";
  const targets = statuses.filter((status) => impact.targetStatusIds.includes(status.id));
  const complete = impact.stranded.every((row) => mapping[row.statusId]);

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("mappingTitle")}</DialogTitle>
          <DialogDescription>{t(targets.length > 0 ? "mappingBody" : "mappingNoTarget")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {impact.stranded.map((row) => (
            <div key={row.statusId} className="grid gap-1.5">
              <Label htmlFor={`map-${row.statusId}`}>{t("mappingRow", { status: name(row.statusId), count: row.count })}</Label>
              <Select
                value={mapping[row.statusId] ?? ""}
                onValueChange={(value) => setMapping((prev) => ({ ...prev, [row.statusId]: value }))}
                disabled={busy || targets.length === 0}
              >
                <SelectTrigger id={`map-${row.statusId}`} className="w-full">
                  <SelectValue placeholder={t("mappingChoose")} />
                </SelectTrigger>
                <SelectContent>
                  {targets.map((status) => (
                    <SelectItem key={status.id} value={status.id}>
                      {status.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button type="button" disabled={busy || !complete} onClick={() => onConfirm(mapping)}>
            {t("mappingConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
