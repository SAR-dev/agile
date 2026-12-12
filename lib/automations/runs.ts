import { desc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRuns } from "@/db/schema/api";
import { listIssues } from "@/lib/issues/read-model";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { evaluableFromSummary } from "./engine";
import { matchesConditions } from "./evaluate";
import { normalizeConditions } from "./service";

/**
 * Automation run history + dry runs (A11b). Runs are recorded by the engine
 * (and the schedule scan) on every execution; dry runs evaluate conditions
 * against current issue summaries without executing anything.
 */
export type AutomationRunView = {
  id: string;
  ruleName: string;
  trigger: string;
  issueKey: string | null;
  status: string;
  detail: Record<string, unknown>;
  createdAt: string;
};

export async function listAutomationRuns(ctx: Ctx, workspaceId: string, limit = 50): Promise<AutomationRunView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const rows = await db
    .select()
    .from(automationRuns)
    .where(eq(automationRuns.workspaceId, workspaceId))
    .orderBy(desc(automationRuns.createdAt))
    .limit(Math.min(Math.max(limit, 1), 100));
  return rows.map((row) => ({
    id: row.id,
    ruleName: row.ruleName,
    trigger: row.trigger,
    issueKey: row.issueKey,
    status: row.status,
    detail: row.detail ?? {},
    createdAt: row.createdAt.toISOString(),
  }));
}

export type DryRunResult = {
  matched: number;
  total: number;
  sample: { key: string; title: string }[];
  skippedCustom: boolean;
};

/**
 * Evaluates conditions against the first 200 workspace issues (newest rank
 * window, like every list surface). Custom-field conditions cannot be
 * evaluated from summaries, so they read as unset and are flagged honestly.
 */
export async function dryRunConditions(ctx: Ctx, workspaceId: string, conditionsRaw: unknown): Promise<DryRunResult> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const conditions = normalizeConditions(conditionsRaw);
  const summaries = await listIssues(ctx, workspaceId, undefined, { limit: 200 });
  const matched = summaries.filter((issue) => matchesConditions(evaluableFromSummary(issue), conditions));
  return {
    matched: matched.length,
    total: summaries.length,
    sample: matched.slice(0, 10).map((issue) => ({ key: issue.key, title: issue.title })),
    skippedCustom: conditions.some((condition) => condition.field.startsWith("custom:")),
  };
}
