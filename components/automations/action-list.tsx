"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { ActionBuilderRow, type BuilderOption, ValueControl } from "@/components/automations/action-row";
import { AddConditionButtons, ConditionList, type ConditionListOptions, newRowId } from "@/components/automations/condition-list";
import { Button } from "@/components/ui/button";
import type { ActionRow } from "@/lib/automations/form";
import { MAX_BLOCK_DEPTH } from "@/lib/automations/tree";

export type ActionListOptions = ConditionListOptions & {
  actionOptions: BuilderOption[];
  actionValueOptions?: Record<string, BuilderOption[]> | undefined;
  setFieldOptions?: BuilderOption[] | undefined;
  paramOptions?: Record<string, BuilderOption[]> | undefined;
  /** What `for_each` can loop over. */
  targetOptions?: BuilderOption[] | undefined;
};

/** The action rows of a rule or of one block branch. `depth` counts the blocks around them. */
export function ActionList({
  heading,
  rows,
  onChange,
  options,
  depth = 0,
}: {
  heading: React.ReactNode;
  rows: ActionRow[];
  onChange?: ((rows: ActionRow[]) => void) | undefined;
  options: ActionListOptions;
  depth?: number;
}) {
  const t = useTranslations("sharedUi.condition");
  const actionOptions =
    depth < MAX_BLOCK_DEPTH
      ? options.actionOptions
      : options.actionOptions.filter((option) => option.value !== "if" && option.value !== "for_each");
  const replace = (next: ActionRow) => onChange?.(rows.map((row) => (row.id === next.id ? next : row)));

  return (
    <>
      <div className="flex items-center gap-2">
        {heading}
        <div className="flex-1" />
        {onChange ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={options.disabled}
            onClick={() => onChange([...rows, { id: newRowId("act"), action: actionOptions[0]?.value ?? "", value: "" }])}
          >
            <Plus className="size-4" /> {t("addAction")}
          </Button>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("emptyActions")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <ActionBuilderRow
              key={row.id}
              row={row}
              actionOptions={actionOptions}
              actionValueOptions={options.actionValueOptions}
              setFieldOptions={options.setFieldOptions}
              paramOptions={options.paramOptions}
              valueOptions={options.valueOptions}
              dateFields={options.dateFields}
              disabled={options.disabled}
              onChange={(patch) => replace({ ...row, ...patch })}
              onRemove={onChange ? () => onChange(rows.filter((entry) => entry.id !== row.id)) : undefined}
            >
              {row.action === "if" || row.action === "for_each" ? (
                <BlockFields row={row} options={options} depth={depth + 1} onChange={replace} />
              ) : null}
            </ActionBuilderRow>
          ))}
        </ul>
      )}
    </>
  );
}

function BlockFields({
  row,
  options,
  depth,
  onChange,
}: {
  row: ActionRow;
  options: ActionListOptions;
  depth: number;
  onChange: (row: ActionRow) => void;
}) {
  const t = useTranslations("sharedUi.condition");
  const heading = (label: string) => <span className="text-xs font-semibold">{label}</span>;
  const branch = (label: string, key: "then" | "else" | "actions") => (
    <ActionList
      heading={heading(label)}
      rows={row[key] ?? []}
      onChange={(rows) => onChange({ ...row, [key]: rows })}
      options={options}
      depth={depth}
    />
  );
  // Due-date windows belong to the scan, not to a test inside a run.
  const fieldOptions = options.fieldOptions.filter((option) => option.value !== "dueWithinDays");
  const conditionProps = { ...options, fieldOptions };
  const setConditions = (conditions: NonNullable<ActionRow["conditions"]>) => onChange({ ...row, conditions });

  return (
    <div className="col-span-full flex min-w-0 flex-col gap-2 border-l-2 border-border pl-3">
      {row.action === "if" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {heading(t("ifConditions"))}
            <span className="flex-1" />
            <AddConditionButtons {...conditionProps} rows={row.conditions ?? []} onChange={setConditions} allowGroups />
          </div>
          <ConditionList {...conditionProps} rows={row.conditions ?? []} onChange={setConditions} />
          {branch(t("then"), "then")}
          {branch(t("otherwise"), "else")}
        </>
      ) : (
        <>
          <span className="grid max-w-xs gap-1">
            <ValueControl
              label={t("forEachTarget")}
              value={row.value}
              options={options.targetOptions}
              disabled={options.disabled}
              onChange={(value) => onChange({ ...row, value })}
            />
          </span>
          {branch(t("forEachActions"), "actions")}
        </>
      )}
    </div>
  );
}
