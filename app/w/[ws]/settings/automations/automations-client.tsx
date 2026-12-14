"use client";

import { CalendarClock, Flame, GitMerge, GitPullRequest, Layers, ListChecks, type LucideIcon, Plus, UserPlus, Zap } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createRuleAction, deleteRuleAction, dryRunAction, updateRuleAction } from "@/app/actions/automations";
import { type ActionRow, ConditionBuilder, type ConditionOperator, type ConditionRow } from "@/components/automations/condition-builder";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { OptionCard, OptionCardGrid } from "@/components/ui/option-card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AUTOMATION_TRIGGERS } from "@/lib/automations/evaluate";
import { AUTOMATION_RECIPES, type AutomationRecipe } from "@/lib/automations/recipes";
import type { AutomationRunView, DryRunResult } from "@/lib/automations/runs";
import type { RuleView } from "@/lib/automations/service";
import { formatDateTime } from "@/lib/format/date";

const RECIPE_ICONS: Record<string, LucideIcon> = {
  "assign-to-creator": UserPlus,
  "due-soon-notify": CalendarClock,
  "epic-done-cascade": Layers,
  "subtask-estimate-rollup": ListChecks,
  "hot-bug-comment": Flame,
  "start-work": Zap,
  "triage-bug": Flame,
  "pr-merged-done": GitMerge,
  "pr-opened-progress": GitPullRequest,
  "pr-checks-failed-comment": Flame,
};

const BUILDER_TO_OP: Record<ConditionOperator, string> = {
  equals: "eq",
  notEquals: "neq",
  contains: "contains",
  before: "before",
  after: "after",
};
const OP_TO_BUILDER: Record<string, ConditionOperator> = {
  eq: "equals",
  neq: "notEquals",
  contains: "contains",
  before: "before",
  after: "after",
};

let rowSeq = 0;
const nextRowId = (prefix: string) => `${prefix}-${rowSeq++}`;

function toConditionRows(conditions: { field: string; op: string; value: unknown }[]): ConditionRow[] {
  return conditions.map((condition) => ({
    id: nextRowId("cond"),
    field: condition.field,
    operator: OP_TO_BUILDER[condition.op] ?? "equals",
    value: condition.value === null || condition.value === undefined ? "" : String(condition.value),
  }));
}

function fromConditionRows(rows: ConditionRow[]): { field: string; op: string; value: unknown }[] {
  return rows
    .filter((row) => row.field && row.value !== "")
    .map((row) => ({
      field: row.field,
      op: BUILDER_TO_OP[row.operator],
      value: row.field === "dueWithinDays" ? Number(row.value) || 0 : row.value,
    }));
}

function toActionRows(actions: { type: string; [key: string]: unknown }[]): ActionRow[] {
  return actions.map((action) => {
    const base = { id: nextRowId("act"), action: action.type, value: "" };
    switch (action.type) {
      case "set_status":
        return { ...base, value: String(action.status ?? "") };
      case "set_field":
        return { ...base, value: `${String(action.field ?? "")}:${action.value === undefined ? "" : String(action.value)}` };
      case "assign":
        return { ...base, value: String(action.assigneeId ?? "") };
      case "add_comment":
        return { ...base, value: String(action.body ?? "") };
      case "call_webhook":
        return { ...base, value: String(action.event ?? "") };
      case "create_from_template":
        return { ...base, value: String(action.templateId ?? "") };
      default:
        return base;
    }
  });
}

function fromActionRows(rows: ActionRow[]): Record<string, unknown>[] {
  return rows.map((row) => {
    switch (row.action) {
      case "set_status":
        return { type: "set_status", status: row.value };
      case "set_field": {
        const separator = row.value.indexOf(":");
        return separator === -1
          ? { type: "set_field", field: row.value, value: "" }
          : { type: "set_field", field: row.value.slice(0, separator), value: row.value.slice(separator + 1) };
      }
      case "assign":
        return { type: "assign", assigneeId: row.value };
      case "add_comment":
        return { type: "add_comment", body: row.value };
      case "call_webhook":
        return { type: "call_webhook", event: row.value };
      case "create_from_template":
        return { type: "create_from_template", templateId: row.value };
      default:
        return { type: row.action };
    }
  });
}

/**
 * Owner-managed automations (A11b): recipe gallery, structured
 * condition/action pickers with dry run, and the run-history log.
 */
export function AutomationsClient({
  slug,
  initial,
  canManage,
  statuses = [],
  types = [],
  runs = [],
}: {
  slug: string;
  initial: RuleView[];
  canManage: boolean;
  statuses?: { key: string; name: string }[];
  types?: { key: string; name: string }[];
  runs?: AutomationRunView[];
}) {
  const t = useTranslations("workspace");
  const ti = useTranslations("issues");
  const te = useTranslations("enums");
  const locale = useLocale();
  const [rows, setRows] = React.useState(initial);
  const [name, setName] = React.useState("");
  const [trigger, setTrigger] = React.useState<string>("issue.created");
  const [conditionRows, setConditionRows] = React.useState<ConditionRow[]>([]);
  const [actionRows, setActionRows] = React.useState<ActionRow[]>([{ id: "act-default", action: "set_field", value: "priority:high" }]);
  const [dryResult, setDryResult] = React.useState<DryRunResult | null>(null);
  const [dryRunning, setDryRunning] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [appliedRecipe, setAppliedRecipe] = React.useState<string | null>(null);

  React.useEffect(() => setRows(initial), [initial]);

  const recipeNameKey = (id: string) =>
    `automationRecipe${id
      .split("-")
      .map((part) => part[0]?.toUpperCase() + part.slice(1))
      .join("")}` as never;
  const applyRecipe = (recipe: AutomationRecipe) => {
    setName(t(recipeNameKey(recipe.id)));
    setTrigger(recipe.trigger);
    setConditionRows(toConditionRows(recipe.conditions));
    setActionRows(toActionRows(recipe.actions));
    setDryResult(null);
    setAppliedRecipe(recipe.id);
  };

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    const result = await createRuleAction({
      slug,
      name: trimmed,
      trigger,
      conditions: fromConditionRows(conditionRows),
      actions: fromActionRows(actionRows),
      enabled: true,
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setRows((prev) => [...prev, result.data]);
    setName("");
    toast.success(t("ruleCreated"));
  };

  const dryRun = async () => {
    setDryRunning(true);
    const result = await dryRunAction({ slug, conditions: fromConditionRows(conditionRows) });
    setDryRunning(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setDryResult(result.data);
  };

  const [deletingRow, setDeletingRow] = React.useState<RuleView | null>(null);

  const toggleEnabled = async (row: RuleView, enabled: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await updateRuleAction({ slug, id: row.id, enabled });
      if (result.ok) setRows((prev) => prev.map((item) => (item.id === row.id ? result.data : item)));
      else toast.error(result.error.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: RuleView) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await deleteRuleAction({ slug, id: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeletingRow(null);
      setRows((prev) => prev.filter((item) => item.id !== row.id));
    } finally {
      setBusy(false);
    }
  };

  const fieldOptions = [
    { value: "status", label: ti("fieldStatus") },
    { value: "category", label: ti("fieldStatus") },
    { value: "type", label: ti("fieldType") },
    { value: "priority", label: ti("fieldPriority") },
    { value: "assigneeId", label: ti("fieldAssignee") },
    { value: "sprintId", label: ti("fieldSprint") },
    { value: "releaseId", label: ti("fieldRelease") },
    { value: "componentId", label: ti("fieldComponent") },
    { value: "label", label: ti("fieldLabels") },
    { value: "dueDate", label: ti("fieldDueDate") },
    { value: "dueWithinDays", label: t("ruleFieldDueWithinDays") },
  ];
  const valueOptions: Record<string, { value: string; label: string }[]> = {
    status: statuses.map((status) => ({ value: status.key, label: status.name })),
    category: ["todo", "doing", "done"].map((value) => ({ value, label: value })),
    type: types.map((type) => ({ value: type.key, label: type.name })),
    priority: ["highest", "high", "medium", "low", "lowest"].map((value) => ({ value, label: te(`priority.${value}` as "priority.high") })),
  };
  const actionOptions = [
    { value: "set_status", label: t("ruleActionSetStatus") },
    { value: "set_field", label: t("ruleActionSetField") },
    { value: "assign", label: t("ruleActionAssign") },
    { value: "add_comment", label: t("ruleActionAddComment") },
    { value: "call_webhook", label: t("ruleActionCallWebhook") },
    { value: "complete_children", label: t("ruleActionCompleteChildren") },
    { value: "rollup_estimate", label: t("ruleActionRollupEstimate") },
  ];
  const runOutcomeText = (run: AutomationRunView) => {
    const actions = (run.detail.actions as { ok?: unknown }[] | undefined) ?? [];
    const ok = actions.filter((action) => action.ok === true).length;
    return t("runActionsSummary", { ok, total: actions.length });
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-3 text-base font-semibold">{t("automationsTitle")}</h2>
        {canManage ? (
          <div className="mb-4 flex flex-col gap-2">
            <p className="text-sm font-medium">{t("automationRecipesTitle")}</p>
            <OptionCardGrid>
              {AUTOMATION_RECIPES.map((recipe) => (
                <OptionCard
                  key={recipe.id}
                  title={t(recipeNameKey(recipe.id))}
                  description={t(`${recipeNameKey(recipe.id)}Desc` as never)}
                  icon={RECIPE_ICONS[recipe.id]}
                  selected={appliedRecipe === recipe.id}
                  useLabel={t("automationRecipeUse")}
                  onUse={() => applyRecipe(recipe)}
                />
              ))}
            </OptionCardGrid>
          </div>
        ) : null}
        <div className="divide-y divide-border rounded-lg border border-border">
          {rows.map((row) => (
            <div key={row.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="text-sm font-medium">{row.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{row.trigger}</span>
              <span className="text-xs text-muted-foreground">
                {t("ruleActionsCount", { count: row.actions.length })}
                {row.enabled ? "" : ` · ${t("ruleDisabled")}`}
              </span>
              <span className="ml-auto flex items-center gap-2">
                <Label className="flex items-center gap-1.5 text-xs font-normal">
                  <Checkbox
                    checked={row.enabled}
                    disabled={!canManage || busy}
                    aria-label={t("ruleEnabled")}
                    onCheckedChange={(checked) => toggleEnabled(row, checked === true)}
                  />
                  {t("ruleEnabled")}
                </Label>
                {canManage ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => setDeletingRow(row)}
                    className="text-destructive"
                  >
                    {t("deleteRule")}
                  </Button>
                ) : null}
              </span>
            </div>
          ))}
          {rows.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">{t("automationsEmpty")}</p> : null}
        </div>
        {canManage ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
            <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0 mt-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="new-rule-name">{t("ruleName")}</Label>
                  <Input id="new-rule-name" value={name} onChange={(event) => setName(event.target.value)} className="w-52" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="new-rule-trigger">{t("ruleTrigger")}</Label>
                  <Select value={trigger} onValueChange={setTrigger}>
                    <SelectTrigger id="new-rule-trigger" className="w-52 font-mono text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {AUTOMATION_TRIGGERS.map((value) => (
                        <SelectItem key={value} value={value} className="font-mono text-xs">
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button type="submit" size="sm" disabled={busy || !name.trim() || actionRows.length === 0}>
                  <Plus className="size-4" /> {t("addRule")}
                </Button>
              </div>
              <ConditionBuilder
                conditions={conditionRows}
                actions={actionRows}
                fieldOptions={fieldOptions}
                actionOptions={actionOptions}
                valueOptions={valueOptions}
                onConditionsChange={(rows) => {
                  setConditionRows(rows);
                  setDryResult(null);
                }}
                onActionsChange={setActionRows}
                onDryRun={() => void dryRun()}
                dryRunResult={dryResult ? { matched: dryResult.matched, total: dryResult.total } : null}
                dryRunning={dryRunning}
                disabled={busy}
              />
              {dryResult?.skippedCustom ? <p className="text-xs text-muted-foreground">{t("dryRunSkippedCustom")}</p> : null}
              {dryResult && dryResult.sample.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t("dryRunSample", { sample: dryResult.sample.map((entry) => entry.key).join(", ") })}
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">{t("ruleHelp")}</p>
            </fieldset>
          </form>
        ) : null}
      </section>

      {canManage ? (
        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="mb-3 text-base font-semibold">{t("automationRunsTitle")}</h2>
          {runs.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("automationRunsEmpty")}</p>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {runs.map((run) => (
                <div key={run.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="text-sm font-medium">{run.ruleName}</span>
                  <span className="font-mono text-xs text-muted-foreground">{run.trigger}</span>
                  {run.issueKey ? (
                    <Link href={`/w/${slug}/issues/${run.issueKey}`} className="font-mono text-xs text-primary hover:underline">
                      {run.issueKey}
                    </Link>
                  ) : null}
                  <span className="text-xs text-muted-foreground">{runOutcomeText(run)}</span>
                  <span className="ml-auto flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{formatDateTime(run.createdAt, locale)}</span>
                    <Lozenge tone={run.status === "failed" ? "danger" : run.status === "partial" ? "progress" : "done"}>
                      {run.status === "failed"
                        ? t("runStatusFailed")
                        : run.status === "partial"
                          ? t("runStatusPartial")
                          : t("runStatusSucceeded")}
                    </Lozenge>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      <AlertDialog
        open={deletingRow !== null}
        onOpenChange={(open) => {
          if (!open && busy) return;
          if (!open) setDeletingRow(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteRuleTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteRuleBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deletingRow) void remove(deletingRow);
              }}
            >
              {t("deleteRule")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
