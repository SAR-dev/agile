"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { PickerOption } from "@/lib/automations/options";
import type { RuleView } from "@/lib/automations/service";
import { missingStatuses } from "@/lib/automations/status-refs";
import { flattenActions } from "@/lib/automations/tree";
import { DISABLED_REASONS } from "./rule-constants";
import { useTriggerLabel } from "./trigger-label";

export function RuleList({
  rows,
  statusKeys,
  projects,
  members,
  canManage,
  busy,
  editingId,
  onToggle,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  rows: RuleView[];
  /** Active status keys; empty when they could not be loaded, which flags nothing. */
  statusKeys: string[];
  projects: PickerOption[];
  members: PickerOption[];
  canManage: boolean;
  busy: boolean;
  editingId: string | null;
  onToggle: (row: RuleView, enabled: boolean) => void;
  onEdit: (row: RuleView) => void;
  onDuplicate: (row: RuleView) => void;
  onDelete: (row: RuleView) => void;
}) {
  const t = useTranslations("workspace");
  const triggerLabel = useTriggerLabel();
  const nameOf = (options: PickerOption[], value: string) => options.find((option) => option.value === value)?.label;
  const reasonText = (reason: string | null) => {
    const key = DISABLED_REASONS[reason as keyof typeof DISABLED_REASONS];
    return key ? t(key) : null;
  };

  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {rows.map((row) => (
        <li
          key={row.id}
          aria-current={row.id === editingId || undefined}
          className="flex flex-wrap items-center gap-2 px-3 py-2 aria-[current]:bg-primary-subtle"
        >
          <span className="text-sm font-medium">{row.name}</span>
          <span className="text-xs text-muted-foreground">{triggerLabel(row.trigger)}</span>
          <span className="text-xs text-muted-foreground">
            {t("ruleActionsCount", { count: flattenActions(row.actions).length })}
            {row.enabled ? "" : ` · ${t("ruleDisabled")}`}
          </span>
          {row.projectId ? <span className="text-xs text-muted-foreground">{nameOf(projects, row.projectId)}</span> : null}
          {row.actorId && nameOf(members, row.actorId) ? (
            <span className="text-xs text-muted-foreground">{t("ruleRunsAs", { name: nameOf(members, row.actorId) as string })}</span>
          ) : null}
          <span className="ml-auto flex flex-wrap items-center gap-2">
            <Label className="flex items-center gap-1.5 text-xs font-normal">
              <Checkbox
                checked={row.enabled}
                disabled={!canManage || busy}
                aria-label={t("ruleEnabled")}
                onCheckedChange={(checked) => onToggle(row, checked === true)}
              />
              {t("ruleEnabled")}
            </Label>
            {canManage ? (
              <>
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => onEdit(row)}>
                  {t("editRule")}
                </Button>
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => onDuplicate(row)}>
                  {t("duplicateRule")}
                </Button>
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => onDelete(row)} className="text-destructive">
                  {t("deleteRule")}
                </Button>
              </>
            ) : null}
          </span>
          {!row.enabled && reasonText(row.disabledReason) ? (
            <p className="w-full text-xs text-destructive">{reasonText(row.disabledReason)}</p>
          ) : null}
          {statusKeys.length > 0 && missingStatuses(row, statusKeys).length > 0 ? (
            <p className="w-full text-xs text-destructive">
              {t("ruleMissingStatus", { statuses: missingStatuses(row, statusKeys).join(", ") })}
            </p>
          ) : null}
        </li>
      ))}
      {rows.length === 0 ? <li className="px-3 py-2 text-sm text-muted-foreground">{t("automationsEmpty")}</li> : null}
    </ul>
  );
}
