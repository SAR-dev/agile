/** The checks and follow-ups of one status move under the ticket's workflow. */
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { tickets as I, ticketLabels as IL } from "@/db/schema/tickets";
import { ticketTypes as IT, statuses as ST } from "@/db/schema/workspaces";
import { fillText } from "@/lib/automations/fill";
import { create as createComment } from "@/lib/comments/mutations";
import { ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { viewerHolds } from "@/lib/workspaces/transition-list";
import { pickTransition, type TransitionActor, type TransitionConditions } from "@/lib/workspaces/workflow-conditions";
import { resolveWorkflow } from "@/lib/workspaces/workflow-resolve";
import type { UpdateTicketInput } from "./schemas";
import type { DetailRow, Tx } from "./types";
import { assigneeStatus, descriptionValues } from "./validate";

/** How a refusal names the fields, for callers that show the message as it is (bulk edit, REST API). */
const REQUIRED_FIELD_NAMES: Record<string, string> = {
  assigneeId: "assignee",
  startDate: "start date",
  dueDate: "due date",
};
const ACTOR_NAMES: Record<TransitionActor, string> = {
  assignee: "the assignee",
  reporter: "the reporter",
  lead: "a project lead",
  owner: "a workspace owner",
};

type Move = {
  workspaceId: string;
  project: { id: string; leadId: string | null };
  ticket: DetailRow;
  typeId: string;
  typeKey: string;
  from: { id: string; name: string } | undefined;
  to: { id: string; name: string };
  input: Omit<UpdateTicketInput, "workspaceId" | "key">;
};

async function openSubtasks(tx: Tx, ticketId: string): Promise<number> {
  const [row] = await tx
    .select({ value: sql<number>`count(*)::int` })
    .from(I)
    .innerJoin(IT, eq(IT.id, I.typeId))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .where(and(eq(I.parentId, ticketId), isNull(I.deletedAt), eq(IT.parentRule, "subtask"), ne(ST.category, "done")));
  return row?.value ?? 0;
}

/** Required fields that would still be empty once this update applies. */
async function missingFields(tx: Tx, { ticket, input }: Move, required: readonly string[]): Promise<string[]> {
  if (required.length === 0) return [];
  const merged = <T>(next: T | undefined, current: T) => (next === undefined ? current : next);
  const description =
    input.description !== undefined || input.descriptionJson !== undefined
      ? descriptionValues(input).descriptionText
      : ticket.descriptionText;
  const labelCount =
    input.labelIds !== undefined
      ? input.labelIds.length
      : (await tx.select({ labelId: IL.labelId }).from(IL).where(eq(IL.ticketId, ticket.id))).length;
  const present: Record<string, boolean> = {
    title: merged(input.title, ticket.title).trim().length > 0,
    description: Boolean(description?.trim()),
    assigneeId: merged(input.assigneeId, ticket.assigneeId) != null,
    startDate: merged(input.startDate, ticket.startDate) != null,
    dueDate: merged(input.dueDate, ticket.dueDate) != null,
    estimate: merged<unknown>(input.estimate, ticket.estimate) != null,
    labels: labelCount > 0,
  };
  return required.filter((field) => !present[field]);
}

/**
 * Throws when the workflow refuses the move: not offered, not this person's to
 * make, or something is missing. Returns what to do after it.
 */
export async function assertMoveAllowed(tx: Tx, ctx: Ctx, move: Move): Promise<TransitionConditions["after"]> {
  const { workspaceId, project, ticket, from, to } = move;
  const workflow = await resolveWorkflow(tx, workspaceId, project.id, move.typeId);
  const edge = pickTransition(workflow, ticket.statusId, to.id);
  const fromName = from?.name ?? "Current";
  if (!edge) {
    throw new ValidationError(`"${fromName}" → "${to.name}" is not an allowed transition for ${move.typeKey} tickets`, {
      status: "transition_not_allowed",
    });
  }

  const who = edge.conditions.who ?? [];
  const permitted =
    who.length === 0 ||
    (who.includes("assignee") && ticket.assigneeId === ctx.userId) ||
    (who.includes("reporter") && ticket.reporterId === ctx.userId) ||
    viewerHolds(ctx, { workspaceId, id: project.id, leadId: project.leadId }, who);
  if (!permitted) {
    throw new ValidationError(`Only ${who.map((actor) => ACTOR_NAMES[actor]).join(" or ")} can move "${fromName}" → "${to.name}"`, {
      status: "transition_not_permitted",
    });
  }

  const missing = await missingFields(tx, move, edge.conditions.must?.requiredFields ?? []);
  const subtasks = edge.conditions.must?.subtasksDone ? await openSubtasks(tx, ticket.id) : 0;
  const subtaskText = `${subtasks} subtask${subtasks === 1 ? " is" : "s are"} not done`;
  if (missing.length > 0) {
    const names = missing.map((field) => REQUIRED_FIELD_NAMES[field] ?? field).join(", ");
    throw new ValidationError(`This transition requires a value for: ${names}${subtasks > 0 ? `; ${subtaskText}` : ""}`, {
      ...Object.fromEntries(missing.map((field) => [field, "required"])),
      status: "transition_requires_fields",
    });
  }
  if (subtasks > 0) {
    throw new ValidationError(`Cannot move to ${to.name}: ${subtaskText}`, { status: "transition_subtasks_open" });
  }
  return edge.conditions.after;
}

/** Who the transition assigns, or null to leave the assignee alone (including someone who has left). */
export async function afterAssignee(
  tx: Tx,
  workspaceId: string,
  ticket: { reporterId: string },
  after: TransitionConditions["after"],
): Promise<string | null> {
  const action = after?.find((item) => item.type === "assign");
  if (!action) return null;
  const userId = action.assigneeId === "reporter" ? ticket.reporterId : action.assigneeId;
  return (await assigneeStatus(tx, workspaceId, userId)) === "active" ? userId : null;
}

/** The move is already saved, so a comment that cannot be posted is logged, not thrown. */
export async function postAfterComment(
  ctx: Ctx,
  workspaceId: string,
  ticket: { id: string; key: string },
  after: TransitionConditions["after"],
): Promise<boolean> {
  const action = after?.find((item) => item.type === "add_comment");
  if (!action) return false;
  try {
    const scope = { workspaceId, ticketId: ticket.id, ownerId: ctx.userId, actorId: ctx.userId };
    await createComment(ctx, workspaceId, ticket.key, { body: await fillText(scope, action.body, "comment", 10000) });
    return true;
  } catch (error) {
    logger.error({ err: error, workspaceId, ticketId: ticket.id }, "transition comment failed");
    return false;
  }
}
