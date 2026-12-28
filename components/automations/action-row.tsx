"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { ActionParamsFields } from "@/components/automations/action-params-fields";
import { PlaceholderField } from "@/components/automations/placeholder-field";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isParamAction } from "@/lib/automations/action-params";
import { type ActionRow, splitSetField } from "@/lib/automations/form";

export type BuilderOption = {
  value: string;
  label: string;
  /** Offered only while it is the stored value. */
  hidden?: boolean | undefined;
};

/** Keeps a stored value selectable even when it is no longer offered. */
export function withCurrent(options: BuilderOption[], value: string): BuilderOption[] {
  return !value || options.some((option) => option.value === value) ? options : [...options, { value, label: value }];
}

/** A Select when there are options to pick from, otherwise free text. */
export function ValueControl({
  label,
  value,
  options = [],
  type,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options?: BuilderOption[];
  type?: "date" | "multiline";
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  if (options.length === 0 && type === "multiline") {
    return <Textarea aria-label={label} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} />;
  }
  if (options.length === 0) {
    // A date input would hide a stored value that is not a date.
    const isDate = type === "date" && /^(\d{4}-\d{2}-\d{2})?$/.test(value);
    return (
      <Input
        aria-label={label}
        type={isDate ? "date" : "text"}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  return (
    <Select value={value || undefined} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {withCurrent(
          options.filter((option) => !option.hidden || option.value === value),
          value,
        ).map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const NO_VALUE = new Set(["complete_children", "rollup_estimate"]);
const BLOCKS = new Set(["if", "for_each"]);

/** The row contents after picking an action type: nothing carries over from the old one. */
function freshAction(action: string): Partial<ActionRow> {
  const value = action === "for_each" ? "subtasks" : "";
  // biome-ignore lint/suspicious/noThenProperty: `then` is the stored name of an `if` block's branch
  return { action, value, conditions: [], then: [], else: [], actions: [] };
}

export function ActionBuilderRow({
  row,
  actionOptions,
  actionValueOptions,
  setFieldOptions,
  paramOptions,
  valueOptions,
  dateFields = [],
  disabled,
  onChange,
  onRemove,
  children,
}: {
  /** The contents of an `if` or `for_each` block. */
  children?: React.ReactNode;
  row: ActionRow;
  actionOptions: BuilderOption[];
  actionValueOptions?: Record<string, BuilderOption[]>;
  /** When given, `set_field` renders a field picker and a value control instead of `field:value` text. */
  setFieldOptions?: BuilderOption[];
  paramOptions?: Record<string, BuilderOption[]>;
  valueOptions?: Record<string, BuilderOption[]>;
  dateFields?: string[];
  disabled?: boolean;
  onChange: (patch: Partial<ActionRow>) => void;
  onRemove?: () => void;
}) {
  const t = useTranslations("sharedUi.condition");
  const locked = disabled || row.locked;
  const setField = row.action === "set_field" && setFieldOptions ? splitSetField(row.value) : null;

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-start gap-2">
      <span className="grid gap-1">
        <Label className="sr-only">{t("actionsTitle")}</Label>
        <Select value={row.action || undefined} onValueChange={(action) => onChange(freshAction(action))} disabled={locked}>
          <SelectTrigger aria-label={t("actionsTitle")}>
            <SelectValue placeholder={t("actionsTitle")} />
          </SelectTrigger>
          <SelectContent>
            {withCurrent(actionOptions, row.action).map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </span>
      <span className="grid gap-1">
        {setField ? (
          <span className="grid grid-cols-2 gap-2">
            <Select value={setField.field || undefined} onValueChange={(field) => onChange({ value: `${field}:` })} disabled={locked}>
              <SelectTrigger aria-label={t("field")}>
                <SelectValue placeholder={t("field")} />
              </SelectTrigger>
              <SelectContent>
                {withCurrent(setFieldOptions ?? [], setField.field).map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <ValueControl
              key={setField.field}
              label={t("value")}
              value={setField.value}
              options={valueOptions?.[setField.field]}
              type={dateFields.includes(setField.field) ? "date" : setField.field === "description" ? "multiline" : undefined}
              disabled={locked || !setField.field}
              onChange={(value) => onChange({ value: `${setField.field}:${value}` })}
            />
          </span>
        ) : row.action === "add_comment" ? (
          <PlaceholderField
            label={t("value")}
            value={row.value}
            multiline
            maxLength={10000}
            disabled={locked}
            onChange={(value) => onChange({ value })}
          />
        ) : NO_VALUE.has(row.action) || isParamAction(row.action) || BLOCKS.has(row.action) ? null : (
          <ValueControl
            label={t("value")}
            value={row.value}
            options={actionValueOptions?.[row.action]}
            disabled={locked}
            onChange={(value) => onChange({ value })}
          />
        )}
      </span>
      {onRemove ? (
        <Button type="button" variant="ghost" size="icon-sm" disabled={locked} aria-label={t("removeRow")} onClick={onRemove}>
          <X className="size-4" />
        </Button>
      ) : null}
      {isParamAction(row.action) ? (
        <ActionParamsFields
          type={row.action}
          value={row.value}
          options={paramOptions}
          disabled={locked}
          onChange={(value) => onChange({ value })}
        />
      ) : null}
      {children}
    </li>
  );
}
