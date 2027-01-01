"use client";

import { CalendarClock, Flame, GitMerge, GitPullRequest, Layers, ListChecks, type LucideIcon, UserPlus, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createRuleAction, deleteRuleAction, updateRuleAction } from "@/app/actions/automations";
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
import { OptionCard, OptionCardGrid } from "@/components/ui/option-card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { changedRuleFields, type RuleDraft, toActionRows, toConditionRows } from "@/lib/automations/form";
import { AUTOMATION_RECIPES, type AutomationRecipe, matchStatusKey, recipeNameKey } from "@/lib/automations/recipes";
import type { AutomationRunView } from "@/lib/automations/runs";
import type { RuleView } from "@/lib/automations/service";
import { RuleForm, type RuleFormStart } from "./rule-form";
import { RuleList } from "./rule-list";
import type { RuleFormData } from "./rule-types";
import { RunHistory } from "./run-history";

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
  "pr-ready-progress": GitPullRequest,
  "pr-review-requested": GitPullRequest,
  "pr-changes-requested": GitPullRequest,
  "pr-approved": GitPullRequest,
};

/** What the form is currently loaded with; `version` remounts it. */
type FormState = { version: number; start: RuleFormStart; editing: RuleView | null; recipeId: string | null; duplicated: boolean };

const blankStart = (): RuleFormStart => ({
  name: "",
  trigger: "ticket.created",
  conditions: [],
  actions: [{ id: "act-default", action: "set_field", value: "priority:high" }],
});

const ruleStart = (rule: RuleView, name: string): RuleFormStart => ({
  name,
  trigger: rule.trigger,
  conditions: toConditionRows(rule.conditions),
  actions: toActionRows(rule.actions),
  projectId: rule.projectId,
  actorId: rule.actorId,
});

/**
 * Owner-managed automations (A11b): recipe gallery, rule list, the create and
 * edit form with dry run, and the run-history log.
 */
export function AutomationsClient({
  slug,
  initial,
  canManage,
  allowAllProjects = true,
  formData,
  runs = [],
  initialRecipeId,
}: {
  slug: string;
  initial: RuleView[];
  canManage: boolean;
  allowAllProjects?: boolean;
  formData: RuleFormData;
  runs?: AutomationRunView[];
  /** Preset named by a link from the integration setup. */
  initialRecipeId?: string | undefined;
}) {
  const t = useTranslations("workspace");
  const [tab, setTab] = React.useState(initialRecipeId || initial.length > 0 ? "rules" : "recipes");
  const [rows, setRows] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [deletingRow, setDeletingRow] = React.useState<RuleView | null>(null);

  React.useEffect(() => setRows(initial), [initial]);

  const loadForm = (next: Partial<Omit<FormState, "version">> = {}) =>
    setForm((prev) => ({
      version: prev.version + 1,
      start: blankStart(),
      editing: null,
      recipeId: null,
      duplicated: false,
      ...next,
    }));

  const openRule = (next: Partial<Omit<FormState, "version">>) => {
    loadForm(next);
    setTab("rules");
    formRef.current?.scrollIntoView?.({ block: "nearest" });
  };

  /** A status this workspace lacks is left blank for the person to pick. */
  const recipeStart = (recipe: AutomationRecipe) => {
    const keys = formData.statuses.map((status) => status.key);
    const actions = toActionRows(recipe.actions).map((row) =>
      row.action === "set_status" ? { ...row, value: matchStatusKey(row.value, keys) } : row,
    );
    return {
      name: t(recipeNameKey(recipe.id) as never),
      trigger: recipe.trigger,
      conditions: toConditionRows(recipe.conditions),
      actions,
    };
  };
  const [form, setForm] = React.useState<FormState>(() => {
    const recipe = canManage ? AUTOMATION_RECIPES.find((item) => item.id === initialRecipeId) : undefined;
    return {
      version: 0,
      start: recipe ? recipeStart(recipe) : blankStart(),
      editing: null,
      recipeId: recipe?.id ?? null,
      duplicated: false,
    };
  });
  const formRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (initialRecipeId) formRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [initialRecipeId]);

  const applyRecipe = (recipe: AutomationRecipe) => {
    loadForm({ recipeId: recipe.id, start: recipeStart(recipe) });
    setTab("rules");
    formRef.current?.scrollIntoView?.({ block: "start" });
  };

  const save = async (draft: RuleDraft): Promise<boolean> => {
    const editing = form.editing;
    const patch = editing ? changedRuleFields(editing, draft) : null;
    if (patch && Object.keys(patch).length === 0) {
      loadForm();
      return true;
    }
    setBusy(true);
    try {
      const result = editing
        ? await updateRuleAction({ slug, id: editing.id, ...patch })
        : await createRuleAction({ slug, ...draft, enabled: true });
      if (!result.ok) {
        toast.error(result.error.message);
        return false;
      }
      setRows((prev) => (editing ? prev.map((row) => (row.id === editing.id ? result.data : row)) : [...prev, result.data]));
      if (editing || form.duplicated) loadForm();
      toast.success(t(editing ? "ruleSaved" : "ruleCreated"));
      return true;
    } finally {
      setBusy(false);
    }
  };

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
      if (form.editing?.id === row.id) loadForm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          {canManage ? <TabsTrigger value="recipes">{t("automationRecipesTitle")}</TabsTrigger> : null}
          <TabsTrigger value="rules">{t("automationsTitle")}</TabsTrigger>
          {canManage ? <TabsTrigger value="history">{t("tabHistory")}</TabsTrigger> : null}
        </TabsList>
        {canManage ? (
          <TabsContent value="recipes" className="mt-3">
            <section className="rounded-lg border border-border bg-card p-4">
              <h2 className="mb-3 text-base font-semibold">{t("automationRecipesTitle")}</h2>
              <p className="mb-3 text-sm text-muted-foreground">{t("automationRecipeUse")}</p>
              <OptionCardGrid>
                {AUTOMATION_RECIPES.map((recipe) => (
                  <OptionCard
                    key={recipe.id}
                    title={t(recipeNameKey(recipe.id) as never)}
                    description={t(`${recipeNameKey(recipe.id)}Desc` as never)}
                    icon={RECIPE_ICONS[recipe.id]}
                    selected={form.recipeId === recipe.id}
                    useLabel={t("automationRecipeUse")}
                    onUse={() => applyRecipe(recipe)}
                  />
                ))}
              </OptionCardGrid>
            </section>
          </TabsContent>
        ) : null}
        <TabsContent value="rules" className="mt-3">
          <section className="rounded-lg border border-border bg-card p-4">
            <h2 className="mb-3 text-base font-semibold">{t("automationsTitle")}</h2>
            {form.recipeId ? (
              <p className="mb-3 rounded-md border border-primary/30 bg-primary-subtle px-3 py-2 text-sm text-primary-strong">
                {t("automationRecipeSelected", { name: t(recipeNameKey(form.recipeId) as never) })}
              </p>
            ) : null}
            <RuleList
              rows={rows}
              statusKeys={formData.statuses.map((status) => status.key)}
              projects={formData.options.projects}
              members={formData.options.members}
              canManage={canManage}
              busy={busy}
              editingId={form.editing?.id ?? null}
              onToggle={toggleEnabled}
              onEdit={(row) => openRule({ editing: row, start: ruleStart(row, row.name) })}
              onDuplicate={(row) =>
                openRule({ duplicated: true, start: ruleStart(row, t("ruleCopyName", { name: row.name }).slice(0, 120)) })
              }
              onDelete={setDeletingRow}
            />
            {canManage ? (
              <div ref={formRef}>
                <RuleForm
                  key={form.version}
                  slug={slug}
                  data={formData}
                  allowAllProjects={allowAllProjects}
                  start={form.start}
                  editing={form.editing !== null}
                  cancellable={form.editing !== null || form.duplicated}
                  busy={busy}
                  onSubmit={save}
                  onCancel={() => loadForm()}
                />
              </div>
            ) : null}
          </section>
        </TabsContent>
        {canManage ? (
          <TabsContent value="history" className="mt-3">
            <RunHistory slug={slug} runs={runs} />
          </TabsContent>
        ) : null}
      </Tabs>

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
