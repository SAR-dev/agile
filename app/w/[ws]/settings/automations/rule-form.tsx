"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { dryRunAction } from "@/app/actions/automations";
import { ConditionBuilder } from "@/components/automations/condition-builder";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScheduleInput } from "@/components/ui/schedule-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AUTOMATION_TRIGGERS, EVENT_CONDITION_FIELDS, isMisplacedField } from "@/lib/automations/evaluate";
import {
  type ActionRow,
  type ConditionRow,
  conditionRowLeaves,
  fromActionRows,
  fromConditionRows,
  isIncompleteAction,
  isIncompleteCondition,
  type RuleDraft,
  scheduleRow,
} from "@/lib/automations/form";
import type { DryRunResult } from "@/lib/automations/runs";
import type { ScheduleValue } from "@/lib/schedule";
import type { RuleFormData } from "./rule-types";
import { useTriggerLabel } from "./trigger-label";
import { useRuleOptions } from "./use-rule-options";

export type RuleFormStart = {
  name: string;
  trigger: string;
  conditions: ConditionRow[];
  actions: ActionRow[];
  projectId?: string | null;
  actorId?: string | null;
};

/** Select items cannot have an empty value, so "none" needs a stand-in. */
const NONE = "none";

const newSchedule = (): ScheduleValue => ({
  cadence: "daily",
  weekdays: [],
  monthDay: 1,
  startDate: new Date().toISOString().slice(0, 10),
});

const isSchedule = (row: ConditionRow) => row.field === "schedule";

/**
 * The create and edit form. The parent remounts it (by `key`) to load a recipe
 * or a rule, so its state only ever starts from `start`.
 */
export function RuleForm({
  slug,
  data,
  allowAllProjects = true,
  start,
  editing,
  cancellable,
  busy,
  onSubmit,
  onCancel,
}: {
  slug: string;
  data: RuleFormData;
  allowAllProjects?: boolean;
  start: RuleFormStart;
  editing: boolean;
  cancellable: boolean;
  busy: boolean;
  /** Resolves true when saved. */
  onSubmit: (draft: RuleDraft) => Promise<boolean>;
  onCancel: () => void;
}) {
  const t = useTranslations("workspace");
  const triggerLabel = useTriggerLabel();
  const { customKinds, fieldOptions, eventFieldOptions, ...options } = useRuleOptions(data);
  const [name, setName] = React.useState(start.name);
  const [trigger, setTrigger] = React.useState(start.trigger);
  const [projectId, setProjectId] = React.useState(
    start.projectId ?? (allowAllProjects ? null : (data.options.projects[0]?.value ?? null)),
  );
  const [actorId, setActorId] = React.useState(start.actorId ?? null);
  const [conditions, setConditions] = React.useState(start.conditions);
  const [actions, setActions] = React.useState(start.actions);
  const [dryResult, setDryResult] = React.useState<DryRunResult | null>(null);
  const [dryRunning, setDryRunning] = React.useState(false);

  // The schedule has its own editor; the builder shows the other conditions.
  const scheduleIndex = conditions.findIndex(isSchedule);
  const scheduleCondition = conditions[scheduleIndex];
  const shownConditions = conditions.filter((row) => !isSchedule(row));
  const schedule = trigger === "schedule" ? (scheduleCondition?.source?.value as ScheduleValue | undefined) : undefined;
  // Under another trigger a schedule could never match, so it is not saved.
  const usedConditions = trigger === "schedule" ? conditions : shownConditions;

  // A rule that creates tickets from a template keeps its trigger: it only works there.
  const fixedTrigger = start.trigger === "schedule" && start.actions.some((row) => row.action === "create_from_template");
  const selectsNothing = trigger === "schedule" && !fixedTrigger && shownConditions.length === 0;
  const badSchedule = !!schedule && (!schedule.startDate || (schedule.cadence === "weekly" && schedule.weekdays.length === 0));
  const incomplete = usedConditions.some(isIncompleteCondition) || actions.some(isIncompleteAction) || badSchedule;
  const leaves = conditionRowLeaves(usedConditions, actions);
  const misplaced = leaves.some((row) => isMisplacedField(row.field, trigger));
  const canSubmit = !busy && !!name.trim() && actions.length > 0 && !incomplete && !misplaced && !selectsNothing;

  const changeTrigger = (next: string) => {
    setTrigger(next);
    setDryResult(null);
    if (next === "schedule" && !conditions.some(isSchedule)) setConditions([...conditions, scheduleRow(newSchedule())]);
  };

  const changeSchedule = (value: ScheduleValue) =>
    setConditions((prev) => prev.map((row) => (isSchedule(row) ? scheduleRow(value, row.id) : row)));

  /** Puts the hidden schedule row back where it was, so an unchanged rule saves unchanged. */
  const changeConditions = (rows: ConditionRow[]) => {
    setConditions(scheduleCondition ? rows.toSpliced(Math.min(scheduleIndex, rows.length), 0, scheduleCondition) : rows);
    setDryResult(null);
  };

  const submit = async () => {
    if (!canSubmit) return;
    const saved = await onSubmit({
      name: name.trim(),
      trigger,
      conditions: fromConditionRows(usedConditions),
      actions: fromActionRows(actions, customKinds),
      projectId,
      actorId,
    });
    if (saved && !editing) setName("");
  };

  const dryRun = async () => {
    setDryRunning(true);
    const result = await dryRunAction({ slug, conditions: fromConditionRows(shownConditions), projectId });
    setDryRunning(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setDryResult(result.data);
  };

  return (
    <form
      aria-label={editing ? t("editRuleTitle") : t("addRule")}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <fieldset disabled={busy} className="m-0 mt-4 flex min-w-0 flex-col gap-3 border-0 p-0">
        {editing ? <h3 className="text-sm font-semibold">{t("editRuleTitle")}</h3> : null}
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid gap-1.5">
            <Label htmlFor="new-rule-name">{t("ruleName")}</Label>
            <Input id="new-rule-name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} className="w-52" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="new-rule-trigger">{t("ruleTrigger")}</Label>
            <Select value={trigger} onValueChange={changeTrigger} disabled={fixedTrigger}>
              <SelectTrigger id="new-rule-trigger" className="w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AUTOMATION_TRIGGERS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {triggerLabel(value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="new-rule-project">{t("ruleProject")}</Label>
            <Select
              value={projectId ?? NONE}
              onValueChange={(value) => {
                setProjectId(value === NONE ? null : value);
                setDryResult(null);
              }}
            >
              <SelectTrigger id="new-rule-project" className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {allowAllProjects ? <SelectItem value={NONE}>{t("ruleAllProjects")}</SelectItem> : null}
                {data.options.projects.map((project) => (
                  <SelectItem key={project.value} value={project.value}>
                    {project.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="new-rule-actor">{t("ruleRunAs")}</Label>
            <Select value={actorId ?? NONE} onValueChange={(value) => setActorId(value === NONE ? null : value)}>
              <SelectTrigger id="new-rule-actor" className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t("ruleRunAsCreator")}</SelectItem>
                {data.options.members.map((member) => (
                  <SelectItem key={member.value} value={member.value}>
                    {member.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" size="sm" disabled={!canSubmit}>
            {editing ? null : <Plus className="size-4" />} {editing ? t("saveRule") : t("addRule")}
          </Button>
          {cancellable ? (
            <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
              {t("cancel")}
            </Button>
          ) : null}
        </div>
        {actorId ? <p className="text-xs text-muted-foreground">{t("ruleRunAsHint")}</p> : null}
        {schedule ? (
          <div className="grid max-w-sm gap-1.5">
            <p className="text-sm font-medium">{t("ruleSchedule")}</p>
            <ScheduleInput value={schedule} onChange={changeSchedule} disabled={busy} />
            {fixedTrigger ? null : <p className="text-xs text-muted-foreground">{t("ruleScheduleHint")}</p>}
          </div>
        ) : null}
        <ConditionBuilder
          {...options}
          allowGroups
          fieldOptions={[
            ...eventFieldOptions.filter((option) => (EVENT_CONDITION_FIELDS[option.value] as readonly string[]).includes(trigger)),
            // The due window belongs to the due date trigger, not to a schedule.
            ...fieldOptions.filter((option) => trigger !== "schedule" || option.value !== "dueWithinDays"),
            ...eventFieldOptions.filter(
              (option) => isMisplacedField(option.value, trigger) && leaves.some((row) => row.field === option.value),
            ),
          ]}
          conditions={shownConditions}
          actions={actions}
          onConditionsChange={changeConditions}
          onActionsChange={setActions}
          onDryRun={() => void dryRun()}
          dryRunResult={dryResult ? { matched: dryResult.matched, total: dryResult.total } : null}
          dryRunning={dryRunning}
          disabled={busy}
        />
        {incomplete ? <p className="text-xs text-muted-foreground">{t("ruleIncomplete")}</p> : null}
        {selectsNothing ? <p className="text-xs text-muted-foreground">{t("ruleScheduleNeedsCondition")}</p> : null}
        {misplaced ? <p className="text-xs text-destructive">{t("ruleMisplacedCondition")}</p> : null}
        {dryResult?.skippedEvent ? <p className="text-xs text-muted-foreground">{t("dryRunSkippedEvent")}</p> : null}
        {dryResult?.skippedCustom ? <p className="text-xs text-muted-foreground">{t("dryRunSkippedCustom")}</p> : null}
        {dryResult && dryResult.sample.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("dryRunSample", { sample: dryResult.sample.map((entry) => entry.key).join(", ") })}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">{t("ruleHelp")}</p>
      </fieldset>
    </form>
  );
}
