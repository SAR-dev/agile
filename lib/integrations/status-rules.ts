/** The "PR opened" and "PR merged" choices of the connect flow, stored as ordinary automation rules. */
import { isDeepStrictEqual } from "node:util";
import { AUTOMATION_RECIPES } from "@/lib/automations/recipes";
import { createRule, listRules, type RuleView, updateRule } from "@/lib/automations/service";
import { ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import { projectStatusIds } from "@/lib/workspaces/project-statuses";
import { listStatuses } from "@/lib/workspaces/statuses";

export type PrStatusChoice = { opened: string | null; merged: string | null };
export type PrRuleNames = Record<"pr.opened" | "pr.ready" | "pr.merged", string>;

export type ConnectProject = {
  key: string;
  name: string;
  statuses: { key: string; name: string }[];
  /** What this project's rules do today. */
  current: PrStatusChoice;
};

type StatusRow = { id: string; key: string; name: string; category: string };

const recipe = (id: string) => AUTOMATION_RECIPES.find((entry) => entry.id === id)?.conditions ?? [];

/**
 * The recipe's "only work not yet started" guard fits the usual "In progress".
 * A later status, such as a review column, has to be reachable from there too.
 */
function conditionsFor(trigger: keyof PrRuleNames, status: StatusRow) {
  if (trigger === "pr.merged") return recipe("pr-merged-done");
  const guard =
    status.key === "in_progress" ? { field: "category", op: "eq", value: "todo" } : { field: "category", op: "neq", value: "done" };
  return trigger === "pr.opened" ? [guard, { field: "prDraft", op: "eq", value: false }] : [guard];
}

/** A rule this flow may edit: its only step is a status move. */
const isStatusRule = (rule: RuleView, trigger: string, projectId: string) =>
  rule.projectId === projectId && rule.trigger === trigger && rule.actions.length === 1 && rule.actions[0]?.type === "set_status";

async function projectStatuses(ctx: Ctx, workspaceId: string, projectId: string): Promise<StatusRow[]> {
  const all = new Map((await listStatuses(ctx, workspaceId)).map((row) => [row.id, row]));
  const used = (await projectStatusIds(workspaceId, projectId)).flatMap((id) => all.get(id) ?? []);
  // Before the first ticket type exists no workflow applies yet, so nothing is ruled out.
  return used.length > 0 ? used : [...all.values()];
}

export async function listConnectProjects(
  ctx: Ctx,
  workspaceId: string,
): Promise<{ projects: ConnectProject[]; hasWorkspaceRules: boolean }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const rules = await listRules(ctx, workspaceId);
  const projects = await Promise.all(
    (await projectService.listForWorkspace(ctx, workspaceId)).map(async (project) => {
      const current = (trigger: string) => {
        const rule = rules.find((entry) => entry.enabled && isStatusRule(entry, trigger, project.id));
        return rule ? String(rule.actions[0]?.status) : null;
      };
      return {
        key: project.key,
        name: project.name,
        statuses: (await projectStatuses(ctx, workspaceId, project.id)).map(({ key, name }) => ({ key, name })),
        current: { opened: current("pr.opened"), merged: current("pr.merged") },
      };
    }),
  );
  const hasWorkspaceRules = rules.some((rule) => rule.enabled && rule.projectId === null && rule.trigger.startsWith("pr."));
  return { projects, hasWorkspaceRules };
}

/**
 * Creates or updates the project's rules. Returns a function that does the
 * writing, so a bad choice is refused before the caller saves anything.
 * An empty choice leaves existing rules alone.
 */
export async function preparePullRequestRules(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  choice: PrStatusChoice,
  names: PrRuleNames,
): Promise<() => Promise<void>> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  if (!choice.opened && !choice.merged) return async () => {};
  const project = (await projectService.listForWorkspace(ctx, workspaceId)).find((row) => row.key === projectKey.trim().toUpperCase());
  if (!project) throw new ValidationError({ key: "git.projectNotFound" });
  const statuses = await projectStatuses(ctx, workspaceId, project.id);
  // A draft PR fires `pr.ready` instead of `pr.opened`, so "opened" covers both.
  const wanted = (
    [
      ["pr.opened", choice.opened],
      ["pr.ready", choice.opened],
      ["pr.merged", choice.merged],
    ] as const
  ).flatMap(([trigger, key]) => {
    if (!key) return [];
    const status = statuses.find((row) => row.key === key);
    if (!status) throw new ValidationError({ key: "git.statusNotInProject" }, { status: "invalid" });
    return [{ trigger, status }];
  });
  return async () => {
    const rules = await listRules(ctx, workspaceId, project.id);
    for (const { trigger, status } of wanted) {
      const conditions = conditionsFor(trigger, status);
      const actions = [{ type: "set_status", status: status.key }];
      const matches = rules.filter((rule) => isStatusRule(rule, trigger, project.id));
      const existing = matches.find((rule) => rule.enabled) ?? matches[0];
      if (!existing) {
        await createRule(ctx, workspaceId, { name: names[trigger], trigger, conditions, actions, projectId: project.id });
      } else if (!existing.enabled || existing.actions[0]?.status !== status.key) {
        // Conditions someone wrote by hand stay; ones this flow or a recipe wrote follow the new status.
        const generated = [recipe(`pr-${trigger === "pr.ready" ? "ready" : "opened"}-progress`), conditionsFor(trigger, status)];
        const previous = statuses.find((row) => row.key === existing.actions[0]?.status);
        if (previous) generated.push(conditionsFor(trigger, previous));
        const untouched = generated.some((entry) => isDeepStrictEqual(entry, existing.conditions));
        await updateRule(ctx, workspaceId, existing.id, { actions, enabled: true, ...(untouched ? { conditions } : {}) });
      }
    }
  };
}
