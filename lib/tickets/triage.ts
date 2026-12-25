import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { tickets as I } from "@/db/schema/tickets";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { recordSprintLeave } from "@/lib/sprints/history";
import { now } from "@/lib/time";
import { formatTicketKey, parseTicketKey } from "@/lib/utils";
import { linkTicket } from "./links";
import { ticketByKey } from "./lookup";
import { getByKey, listTicketsPage, writeEvent } from "./read-model";
import type { TicketSummary } from "./types";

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
): Promise<TicketSummary[]> {
  const page = await listTicketsPage(ctx, workspaceId, projectKey, {
    inTriage: true,
    triageSnoozed: options.snoozed ? "snoozed" : "visible",
    sort: "created-asc",
    limit: 100,
  });
  return page.items;
}

async function triageTicket(ctx: Ctx, workspaceId: string, key: string, action: "ticket:edit" | "ticket:delete" = "ticket:edit") {
  const { ticket, project } = await ticketByKey(ctx, workspaceId, key, action);
  if (!ticket.inTriage) throw new ValidationError({ key: "triageNotInTriage" }, { key: "not_in_triage" });
  return { ticket, project };
}

export async function acceptTriage(ctx: Ctx, workspaceId: string, key: string) {
  const { ticket, project } = await triageTicket(ctx, workspaceId, key);
  if (project.triageRequirePriority && ticket.priority === "medium") {
    throw new ValidationError({ key: "triagePriorityRequired" }, { priority: "required" });
  }
  await db.transaction(async (tx) => {
    await tx.update(I).set({ inTriage: false, triagedAt: now(), triageSnoozedUntil: null }).where(eq(I.id, ticket.id));
    await writeEvent(tx, ticket.id, ctx.userId, "field_changed", { field: "triage", from: true, to: false });
  });
  return getByKey(ctx, workspaceId, key);
}

/** Declining archives the ticket, so it follows the delete rule: workspace owner, project lead or reporter. */
export async function declineTriage(ctx: Ctx, workspaceId: string, key: string): Promise<{ id: string; key: string }> {
  const { ticket, project } = await triageTicket(ctx, workspaceId, key, "ticket:delete");
  // Archive and leave triage in one transaction: a crash between the two
  // writes must not strand a deleted ticket still flagged in_triage.
  await db.transaction(async (tx) => {
    await tx.update(I).set({ deletedAt: now(), inTriage: false }).where(eq(I.id, ticket.id));
    await recordSprintLeave(tx, ticket.id);
    await writeEvent(tx, ticket.id, ctx.userId, "field_changed", { field: "deleted", from: false, to: true });
  });
  return { id: ticket.id, key: formatTicketKey(project.key, ticket.number) };
}

export async function mergeTriageDuplicate(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  targetKey: string,
): Promise<{ sourceKey: string; targetKey: string }> {
  // Merging archives the source, so it needs the same permission as decline. Checked before the link is written.
  const { ticket, project } = await triageTicket(ctx, workspaceId, key, "ticket:delete");
  const parsed = parseTicketKey(targetKey.trim().toUpperCase());
  if (!parsed) throw new ValidationError({ key: "triageChooseDuplicate" }, { targetKey: "invalid" });
  const target = formatTicketKey(parsed.projectKey, parsed.number);
  const source = formatTicketKey(project.key, ticket.number);
  if (target === source) throw new ValidationError({ key: "triageDuplicateSelf" }, { targetKey: "invalid" });
  await linkTicket(ctx, workspaceId, source, target, "duplicates");
  await db.transaction(async (tx) => {
    await tx.update(I).set({ deletedAt: now(), inTriage: false }).where(eq(I.id, ticket.id));
    await recordSprintLeave(tx, ticket.id);
    await writeEvent(tx, ticket.id, ctx.userId, "field_changed", { field: "deleted", from: false, to: true });
  });
  return { sourceKey: source, targetKey: target };
}

export async function snoozeTriage(ctx: Ctx, workspaceId: string, key: string, until: string | null): Promise<TicketSummary> {
  const { ticket } = await triageTicket(ctx, workspaceId, key);
  let snoozedUntil: Date | null = null;
  if (until !== null) {
    const parsed = new Date(until);
    const stamp = now().getTime();
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= stamp || parsed.getTime() > stamp + 30 * 86_400_000) {
      throw new ValidationError({ key: "triageSnoozeRange" }, { until: "invalid" });
    }
    snoozedUntil = parsed;
  }
  await db.update(I).set({ triageSnoozedUntil: snoozedUntil }).where(eq(I.id, ticket.id));
  return getByKey(ctx, workspaceId, key);
}
