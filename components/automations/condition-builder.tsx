"use client";

import { Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { ActionList } from "@/components/automations/action-list";
import type { BuilderOption } from "@/components/automations/action-row";
import { AddConditionButtons, ConditionList } from "@/components/automations/condition-list";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { ActionRow, ConditionOperator, ConditionRow } from "@/lib/automations/form";
import { cn } from "@/lib/utils";

export type { ActionRow, ConditionOperator, ConditionRow };

export type ConditionBuilderProps = {
  conditions?: ConditionRow[];
  actions?: ActionRow[];
  fieldOptions?: { value: string; label: string }[];
  actionOptions?: { value: string; label: string }[];
  /**
   * Optional pickable values keyed by field. When a field has options here the
   * value cell renders a Select (labels stay translated); otherwise free text.
   */
  valueOptions?: Record<string, { value: string; label: string }[]>;
  /** Pickable values keyed by action type (`set_status`, `assign`). */
  actionValueOptions?: Record<string, BuilderOption[]>;
  /** Fields `set_field` can write; values come from `valueOptions`. */
  setFieldOptions?: BuilderOption[];
  /** Pickable values for the settings of actions that have several (`create_ticket`, `notify`, …). */
  paramOptions?: Record<string, BuilderOption[]>;
  /** What `for_each` can loop over. */
  targetOptions?: BuilderOption[];
  /** Offer "any of" condition groups. */
  allowGroups?: boolean;
  /** Fields whose free-text value is a date. */
  dateFields?: string[];
  onConditionsChange?: (conditions: ConditionRow[]) => void;
  onActionsChange?: (actions: ActionRow[]) => void;
  onDryRun?: () => void;
  dryRunResult?: { matched: number; total: number } | null;
  dryRunning?: boolean;
  disabled?: boolean;
  className?: string;
};

/** Rows of field/operator/value conditions and action rows, plus a dry-run result (Wave 0). Replaces raw JSON editing. */
export function ConditionBuilder({
  conditions = [],
  actions = [],
  fieldOptions = [],
  actionOptions = [],
  valueOptions,
  actionValueOptions,
  setFieldOptions,
  paramOptions,
  dateFields,
  targetOptions,
  allowGroups,
  onConditionsChange,
  onActionsChange,
  onDryRun,
  dryRunResult,
  dryRunning,
  disabled,
  className,
}: ConditionBuilderProps) {
  const t = useTranslations("sharedUi.condition");
  const conditionOptions = { fieldOptions, valueOptions, dateFields, disabled };

  return (
    <div data-slot="condition-builder" className={cn("flex flex-col gap-4 rounded-lg border border-border bg-card p-3", className)}>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{t("title")}</span>
          <div className="flex-1" />
          {onConditionsChange ? (
            <AddConditionButtons rows={conditions} onChange={onConditionsChange} allowGroups={allowGroups} {...conditionOptions} />
          ) : null}
        </div>
        <ConditionList rows={conditions} onChange={onConditionsChange} {...conditionOptions} />
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <ActionList
          heading={<span className="text-sm font-semibold">{t("actionsTitle")}</span>}
          rows={actions}
          onChange={onActionsChange}
          options={{
            ...conditionOptions,
            actionOptions,
            actionValueOptions,
            setFieldOptions,
            paramOptions,
            targetOptions,
          }}
        />
      </div>

      {onDryRun ? (
        <div className="flex items-center gap-2 border-t border-border pt-3">
          <Button type="button" variant="secondary" size="sm" disabled={disabled || dryRunning} onClick={onDryRun}>
            {dryRunning ? <Spinner /> : <Play className="size-4" />} {t("dryRun")}
          </Button>
          {dryRunResult ? (
            <span role="status" className="text-sm text-muted-foreground">
              {t("matched", { matched: dryRunResult.matched, total: dryRunResult.total })}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
