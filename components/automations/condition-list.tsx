"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type BuilderOption, ValueControl, withCurrent } from "@/components/automations/action-row";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ConditionOperator, ConditionRow } from "@/lib/automations/form";

const OPERATORS: ConditionOperator[] = ["equals", "notEquals", "contains", "before", "after"];
/** The scheduled due-date scan reads this from the top level only. */
const TOP_LEVEL_ONLY = "dueWithinDays";

export type ConditionListOptions = {
  fieldOptions: BuilderOption[];
  valueOptions?: Record<string, BuilderOption[]> | undefined;
  dateFields?: string[] | undefined;
  disabled?: boolean | undefined;
};

let sequence = 0;
export const newRowId = (prefix: string) => `${prefix}-new-${Date.now()}-${sequence++}`;

const newCondition = (fieldOptions: BuilderOption[]): ConditionRow => ({
  id: newRowId("cond"),
  field: fieldOptions[0]?.value ?? "",
  operator: "equals",
  value: "",
});

const nestedFields = (fieldOptions: BuilderOption[]) => fieldOptions.filter((option) => option.value !== TOP_LEVEL_ONLY);

export function AddConditionButtons({
  rows,
  onChange,
  allowGroups,
  fieldOptions,
  disabled,
}: ConditionListOptions & { rows: ConditionRow[]; onChange: (rows: ConditionRow[]) => void; allowGroups?: boolean | undefined }) {
  const t = useTranslations("sharedUi.condition");
  return (
    <span className="flex flex-wrap items-center justify-end gap-2">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={disabled}
        onClick={() => onChange([...rows, newCondition(fieldOptions)])}
      >
        <Plus className="size-4" /> {t("addCondition")}
      </Button>
      {allowGroups ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => {
            const any = [newCondition(nestedFields(fieldOptions))];
            onChange([...rows, { id: newRowId("group"), field: "", operator: "equals", value: "", any }]);
          }}
        >
          <Plus className="size-4" /> {t("addGroup")}
        </Button>
      ) : null}
    </span>
  );
}

/** Condition rows and "any of" groups. Without `onChange` rows cannot be removed or edited. */
export function ConditionList({
  rows,
  onChange,
  ...options
}: ConditionListOptions & { rows: ConditionRow[]; onChange?: ((rows: ConditionRow[]) => void) | undefined }) {
  const t = useTranslations("sharedUi.condition");
  const { fieldOptions, valueOptions, dateFields, disabled } = options;
  const replace = (next: ConditionRow) => onChange?.(rows.map((row) => (row.id === next.id ? next : row)));
  const remove = (id: string) => onChange?.(rows.filter((row) => row.id !== id));

  const update = (row: ConditionRow, patch: Partial<ConditionRow>) => {
    // Changing field: drop a value the new field cannot take from its options.
    if (patch.field !== undefined && patch.field !== row.field) {
      const allowed = valueOptions?.[patch.field] ?? [];
      if (allowed.length > 0 && !allowed.some((option) => option.value === row.value)) return replace({ ...row, ...patch, value: "" });
    }
    replace({ ...row, ...patch });
  };

  const removeButton = (row: ConditionRow) =>
    onChange ? (
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        disabled={disabled || row.locked}
        aria-label={t("removeRow")}
        onClick={() => remove(row.id)}
      >
        <X className="size-4" />
      </Button>
    ) : null;

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{t("emptyConditions")}</p>;

  return (
    <ul className="flex flex-col gap-2">
      {rows.map((row) =>
        row.any ? (
          <li key={row.id} className="flex flex-col gap-2 rounded-md border border-border p-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold">{t("anyOf")}</span>
              <span className="flex-1" />
              {onChange ? (
                <AddConditionButtons
                  {...options}
                  fieldOptions={nestedFields(fieldOptions)}
                  rows={row.any}
                  onChange={(any) => replace({ ...row, any })}
                />
              ) : null}
              {removeButton(row)}
            </div>
            <ConditionList
              {...options}
              fieldOptions={nestedFields(fieldOptions)}
              rows={row.any}
              onChange={(any) => replace({ ...row, any })}
            />
          </li>
        ) : (
          <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
            <span className="grid gap-1">
              <Label className="sr-only">{t("field")}</Label>
              <Select value={row.field || undefined} onValueChange={(field) => update(row, { field })} disabled={disabled || row.locked}>
                <SelectTrigger aria-label={t("field")}>
                  <SelectValue placeholder={t("field")} />
                </SelectTrigger>
                <SelectContent>
                  {withCurrent(fieldOptions, row.field).map((option) => (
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
                onValueChange={(operator) => update(row, { operator: operator as ConditionOperator })}
                disabled={disabled || row.locked}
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
              <ValueControl
                key={row.field}
                label={t("value")}
                value={row.value}
                options={valueOptions?.[row.field]}
                type={dateFields?.includes(row.field) ? "date" : undefined}
                disabled={disabled || row.locked}
                onChange={(value) => update(row, { value })}
              />
            </span>
            {removeButton(row)}
          </li>
        ),
      )}
    </ul>
  );
}
