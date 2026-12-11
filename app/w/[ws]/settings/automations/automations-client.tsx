"use client";

import { CalendarClock, Flame, Layers, ListChecks, type LucideIcon, Plus, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createRuleAction, deleteRuleAction, updateRuleAction } from "@/app/actions/automations";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OptionCard, OptionCardGrid } from "@/components/ui/option-card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AUTOMATION_TRIGGERS } from "@/lib/automations/evaluate";
import { AUTOMATION_RECIPES, type AutomationRecipe } from "@/lib/automations/recipes";
import type { RuleView } from "@/lib/automations/service";

function parseJsonArray(raw: string, field: string): unknown[] | null {
  try {
    const parsed = JSON.parse(raw || "[]") as unknown;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    toast.error(field);
    return null;
  }
}

const RECIPE_ICONS: Record<string, LucideIcon> = {
  "assign-to-creator": UserPlus,
  "due-soon-notify": CalendarClock,
  "epic-done-cascade": Layers,
  "subtask-estimate-rollup": ListChecks,
  "hot-bug-comment": Flame,
};

/** Owner-managed automation rules: recipe gallery + trigger + JSON conditions/actions (v1 form fields, no visual builder). */
export function AutomationsClient({ slug, initial, canManage }: { slug: string; initial: RuleView[]; canManage: boolean }) {
  const t = useTranslations("workspace");
  const [rows, setRows] = React.useState(initial);
  const [name, setName] = React.useState("");
  const [trigger, setTrigger] = React.useState<string>("issue.created");
  const [conditions, setConditions] = React.useState("[]");
  const [actions, setActions] = React.useState('[{"type":"set_field","field":"priority","value":"high"}]');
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
    setConditions(JSON.stringify(recipe.conditions));
    setActions(JSON.stringify(recipe.actions));
    setAppliedRecipe(recipe.id);
  };

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const parsedConditions = parseJsonArray(conditions, t("ruleInvalidJson"));
    const parsedActions = parseJsonArray(actions, t("ruleInvalidJson"));
    if (!parsedConditions || !parsedActions) return;
    setBusy(true);
    const result = await createRuleAction({
      slug,
      name: trimmed,
      trigger,
      conditions: parsedConditions,
      actions: parsedActions,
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

  const toggleEnabled = (row: RuleView, enabled: boolean) => {
    void updateRuleAction({ slug, id: row.id, enabled }).then((result) => {
      if (result.ok) setRows((prev) => prev.map((item) => (item.id === row.id ? result.data : item)));
      else toast.error(result.error.message);
    });
  };

  const remove = (row: RuleView) => {
    void deleteRuleAction({ slug, id: row.id }).then((result) => {
      if (result.ok) setRows((prev) => prev.filter((item) => item.id !== row.id));
      else toast.error(result.error.message);
    });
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
                    disabled={!canManage}
                    aria-label={t("ruleEnabled")}
                    onCheckedChange={(checked) => toggleEnabled(row, checked === true)}
                  />
                  {t("ruleEnabled")}
                </Label>
                {canManage ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => remove(row)} className="text-destructive">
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
            className="mt-4 flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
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
              <Button type="submit" size="sm" disabled={busy || !name.trim()}>
                <Plus className="size-4" /> {t("addRule")}
              </Button>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-rule-conditions">{t("ruleConditions")}</Label>
              <Textarea
                id="new-rule-conditions"
                value={conditions}
                onChange={(event) => setConditions(event.target.value)}
                rows={2}
                className="font-mono text-xs"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-rule-actions">{t("ruleActions")}</Label>
              <Textarea
                id="new-rule-actions"
                value={actions}
                onChange={(event) => setActions(event.target.value)}
                rows={2}
                className="font-mono text-xs"
              />
            </div>
            <p className="text-xs text-muted-foreground">{t("ruleHelp")}</p>
          </form>
        ) : null}
      </section>
    </div>
  );
}
