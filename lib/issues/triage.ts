import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { issues as I } from "@/db/schema/issues";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { formatIssueKey, parseIssueKey } from "@/lib/utils";
import { linkIssue } from "./links";
import { issueByKey } from "./lookup";
import { getByKey, listIssuesPage, writeEvent } from "./read-model";
import type { IssueSummary } from "./types";

/**
 * Triage queue (B1): API/integration intake (see create.ts) waits here until
 * a human accepts it into the project, declines it (archive), merges it as a
 * duplicate, or snoozes it. FIFO by creation; snoozed items wait in their own
 * view until their instant passes.
 */

export async function listTriageQueue(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  options: { snoozed?: boolean } = {},
): Promise<IssueSummary[]> {
  const page = await listIssuesPage(ctx, workspaceId, projectKey, {
    inTriage: true,
    triageSnoozed: options.snoozed ? "snoozed" : "visible",
    sort: "created-asc",
    limit: 100,
  });
  return page.items;
}

async function triageIssue(ctx: Ctx, workspaceId: string, key: string) {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, "issue:edit");
  if (!issue.inTriage) throw new ValidationError("Issue is not in triage", { key: "not_in_triage" });
  return { issue, project };
}

export async function acceptTriage(ctx: Ctx, workspaceId: string, key: string) {
  const { issue, project } = await triageIssue(ctx, workspaceId, key);
  if (project.triageRequirePriority && issue.priority === "medium") {
    throw new ValidationError("A priority is required before accepting from triage", { priority: "required" });
  }
  await db.transaction(async (tx) => {
    await tx.update(I).set({ inTriage: false, triagedAt: now(), triageSnoozedUntil: null }).where(eq(I.id, issue.id));
    await writeEvent(tx, issue.id, ctx.userId, "field_changed", { field: "triage", from: true, to: false });
  });
  return getByKey(ctx, workspaceId, key);
}

export async function declineTriage(ctx: Ctx, workspaceId: string, key: string): Promise<{ id: string; key: string }> {
  const { issue, project } = await triageIssue(ctx, workspaceId, key);
  // Archive and leave triage in one transaction: a crash between the two
  // writes must not strand a deleted issue still flagged in_triage.
  await db.transaction(async (tx) => {
    await tx.update(I).set({ deletedAt: now(), inTriage: false }).where(eq(I.id, issue.id));
    await writeEvent(tx, issue.id, ctx.userId, "field_changed", { field: "deleted", from: false, to: true });
  });
  return { id: issue.id, key: formatIssueKey(project.key, issue.number) };
}

export async function mergeTriageDuplicate(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  targetKey: string,
): Promise<{ sourceKey: string; targetKey: string }> {
  const { issue, project } = await triageIssue(ctx, workspaceId, key);
  const parsed = parseIssueKey(targetKey.trim().toUpperCase());
  if (!parsed) throw new ValidationError("Choose the issue this duplicates", { targetKey: "invalid" });
  const target = formatIssueKey(parsed.projectKey, parsed.number);
  const source = formatIssueKey(project.key, issue.number);
  if (target === source) throw new ValidationError("An issue cannot be a duplicate of itself", { targetKey: "invalid" });
  await linkIssue(ctx, workspaceId, source, target, "duplicates");
  await db.transaction(async (tx) => {
    await tx.update(I).set({ deletedAt: now(), inTriage: false }).where(eq(I.id, issue.id));
    await writeEvent(tx, issue.id, ctx.userId, "field_changed", { field: "deleted", from: false, to: true });
  });
  return { sourceKey: source, targetKey: target };
}

export async function snoozeTriage(ctx: Ctx, workspaceId: string, key: string, until: string | null): Promise<IssueSummary> {
  const { issue } = await triageIssue(ctx, workspaceId, key);
  let snoozedUntil: Date | null = null;
  if (until !== null) {
    const parsed = new Date(until);
    const stamp = now().getTime();
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= stamp || parsed.getTime() > stamp + 30 * 86_400_000) {
      throw new ValidationError("Snooze until must be in the future and within 30 days", { until: "invalid" });
    }
    snoozedUntil = parsed;
  }
  await db.update(I).set({ triageSnoozedUntil: snoozedUntil }).where(eq(I.id, issue.id));
  return getByKey(ctx, workspaceId, key);
}
