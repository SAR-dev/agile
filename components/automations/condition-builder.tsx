"use client";

import { Play, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export type ConditionOperator = "equals" | "notEquals" | "contains" | "before" | "after";

export type ConditionRow = { id: string; field: string; operator: ConditionOperator; value: string };
export type ActionRow = { id: string; action: string; value: string };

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
  onConditionsChange?: (conditions: ConditionRow[]) => void;
  onActionsChange?: (actions: ActionRow[]) => void;
  onDryRun?: () => void;
  dryRunResult?: { matched: number; total: number } | null;
  dryRunning?: boolean;
  disabled?: boolean;
  className?: string;
};

const OPERATORS: ConditionOperator[] = ["equals", "notEquals", "contains", "before", "after"];

/** Rows of field/operator/value conditions and action rows, plus a dry-run result (Wave 0). Replaces raw JSON editing. */
export function ConditionBuilder({
  conditions = [],
  actions = [],
  fieldOptions = [],
  actionOptions = [],
  valueOptions,
  onConditionsChange,
  onActionsChange,
  onDryRun,
  dryRunResult,
  dryRunning,
  disabled,
  className,
}: ConditionBuilderProps) {
  const t = useTranslations("sharedUi.condition");
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}-${Date.now()}-${counter++}`;

  const updateCondition = (id: string, patch: Partial<ConditionRow>) =>
    onConditionsChange?.(
      conditions.map((row) => {
        if (row.id !== id) return row;
        // Changing field: drop a value the new field cannot take from its options.
        if (patch.field !== undefined && patch.field !== row.field) {
          const options = valueOptions?.[patch.field] ?? [];
          if (options.length > 0 && !options.some((option) => option.value === row.value)) return { ...row, ...patch, value: "" };
        }
        return { ...row, ...patch };
      }),
    );
  const updateAction = (id: string, patch: Partial<ActionRow>) =>
    onActionsChange?.(actions.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  return (
    <div data-slot="condition-builder" className={cn("flex flex-col gap-4 rounded-lg border border-border bg-card p-3", className)}>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{t("title")}</span>
          <div className="flex-1" />
          {onConditionsChange ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() =>
                onConditionsChange([
                  ...conditions,
                  { id: nextId("cond"), field: fieldOptions[0]?.value ?? "", operator: "equals", value: "" },
                ])
              }
            >
              <Plus className="size-4" /> {t("addCondition")}
            </Button>
          ) : null}
        </div>
        {conditions.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("emptyConditions")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {conditions.map((row) => (
              <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                <span className="grid gap-1">
                  <Label className="sr-only">{t("field")}</Label>
                  <Select value={row.field || undefined} onValueChange={(field) => updateCondition(row.id, { field })} disabled={disabled}>
                    <SelectTrigger aria-label={t("field")}>
                      <SelectValue placeholder={t("field")} />
                    </SelectTrigger>
                    <SelectContent>
                      {fieldOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </span>
                <span className="grid gap-1">
                  <Label className="sr-only">{t("operator")}</Label>
                  <Select
                    value={row.operator}
                    onValueChange={(operator) => updateCondition(row.id, { operator: operator as ConditionOperator })}
                    disabled={disabled}
                  >
                    <SelectTrigger aria-label={t("operator")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {OPERATORS.map((operator) => (
                        <SelectItem key={operator} value={operator}>
                          {t(operator)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </span>
                <span className="grid gap-1">
                  <Label className="sr-only">{t("value")}</Label>
                  {(valueOptions?.[row.field]?.length ?? 0) > 0 ? (
                    <Select
                      value={row.value || undefined}
                      onValueChange={(value) => updateCondition(row.id, { value })}
                      disabled={disabled}
                    >
                      <SelectTrigger aria-label={t("value")}>
                        <SelectValue placeholder={t("value")} />
                      </SelectTrigger>
                      <SelectContent>
                        {(valueOptions?.[row.field] ?? []).map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      aria-label={t("value")}
                      value={row.value}
                      disabled={disabled}
                      onChange={(event) => updateCondition(row.id, { value: event.target.value })}
                    />
                  )}
                </span>
                {onConditionsChange ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled}
                    aria-label={t("removeRow")}
                    onClick={() => onConditionsChange(conditions.filter((entry) => entry.id !== row.id))}
                  >
                    <X className="size-4" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{t("actionsTitle")}</span>
          <div className="flex-1" />
          {onActionsChange ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() => onActionsChange([...actions, { id: nextId("act"), action: actionOptions[0]?.value ?? "", value: "" }])}
            >
              <Plus className="size-4" /> {t("addAction")}
            </Button>
          ) : null}
        </div>
        {actions.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("emptyActions")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {actions.map((row) => (
              <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                <span className="grid gap-1">
                  <Label className="sr-only">{t("actionsTitle")}</Label>
                  <Select value={row.action || undefined} onValueChange={(action) => updateAction(row.id, { action })} disabled={disabled}>
                    <SelectTrigger aria-label={t("actionsTitle")}>
                      <SelectValue placeholder={t("actionsTitle")} />
                    </SelectTrigger>
                    <SelectContent>
                      {actionOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </span>
                <span className="grid gap-1">
                  <Label className="sr-only">{t("value")}</Label>
                  <Input
                    aria-label={t("value")}
                    value={row.value}
                    disabled={disabled}
                    onChange={(event) => updateAction(row.id, { value: event.target.value })}
                  />
                </span>
                {onActionsChange ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled}
                    aria-label={t("removeRow")}
                    onClick={() => onActionsChange(actions.filter((entry) => entry.id !== row.id))}
                  >
                    <X className="size-4" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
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
