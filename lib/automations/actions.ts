import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { webhookSubscriptions as WS } from "@/db/schema/api";
import { labels as L, projects as P } from "@/db/schema/projects";
import { tickets as I, ticketLabels as IL, ticketWatchers as IW } from "@/db/schema/tickets";
import { ValidationError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx, effectiveProjectRole } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { create as createTicket } from "@/lib/tickets/create";
import { linkTicket } from "@/lib/tickets/links";
import type { LinkRelation, TicketDetail } from "@/lib/tickets/types";
import { addLabel, removeLabel } from "@/lib/tickets/update";
import { assigneeStatus } from "@/lib/tickets/validate";
import { chatTargetFor } from "@/lib/webhooks/chat-format";
import { queueDelivery } from "@/lib/webhooks/emit";
import { DEFAULT_LINK } from "./action-params";
import { type FillScope, fillText } from "./fill";
import type { Destination } from "./placeholders";
import type { AutomationAction } from "./service";

/**
 * The actions added in phase 3. Every one throws when it cannot do what the
 * rule says, so the engine records the failure in run history.
 */

/** Carried between the actions of one run, so a later action can use an earlier one's result. */
export type RunContext = { createdKey?: string; actorId?: string | undefined };

export type ActionScope = { workspaceId: string; detail: TicketDetail; ownerCtx: Ctx; run: RunContext };

/** Fills a rule's text with the trigger ticket's values. */
export function fill(scope: ActionScope, text: string, destination: Destination, max: number): Promise<string> {
  const { workspaceId, detail, ownerCtx, run } = scope;
  const values: FillScope = { workspaceId, ticketId: detail.id, ownerId: ownerCtx.userId, actorId: run.actorId };
  return fillText(values, text, destination, max);
}

/** The trigger ticket as stored now: an earlier action of the same run may have changed it. */
async function currentTicket(workspaceId: string, ticketId: string) {
  const [row] = await db
    .select({ projectId: I.projectId, assigneeId: I.assigneeId, reporterId: I.reporterId, title: I.title })
    .from(I)
    .innerJoin(P, eq(P.id, I.projectId))
    .where(and(eq(I.id, ticketId), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new ValidationError("The ticket no longer exists");
  return row;
}

/** The new ticket never triggers rules: the engine's depth guard is active. */
export async function createTicketAction(scope: ActionScope, action: AutomationAction): Promise<void> {
  const { ownerCtx: ctx, workspaceId, detail, run } = scope;
  const ticket = await currentTicket(workspaceId, detail.id);
  const wanted = typeof action.assigneeId === "string" ? action.assigneeId : null;
  let assigneeId = wanted === "reporter" ? ticket.reporterId : wanted === "assignee" ? ticket.assigneeId : wanted;
  // Nobody picked this person just now: create the ticket unassigned.
  if (assigneeId && (await assigneeStatus(db, workspaceId, assigneeId)) === "deactivated") assigneeId = null;
  const created = await createTicket(ctx, workspaceId, {
    projectKey: detail.projectKey,
    type: String(action.ticketType),
    title: await fill(scope, String(action.title), "text", 255),
    ...(action.description ? { description: await fill(scope, String(action.description), "text", 20000) } : {}),
    ...(action.priority ? { priority: action.priority as TicketDetail["priority"] } : {}),
    ...(assigneeId ? { assigneeId } : {}),
    ...(action.asSubtask === true ? { parentId: detail.id } : {}),
  });
  run.createdKey = created.key;
}

/** Labels belong to a project and rules to the workspace, so a rule names a label and it is resolved here. */
export async function labelAction({ ownerCtx: ctx, workspaceId, detail }: ActionScope, action: AutomationAction): Promise<void> {
  const name = String(action.label);
  const add = action.type === "add_label";
  const ticket = await currentTicket(workspaceId, detail.id);
  const [label] = await db
    .select({ id: L.id })
    .from(L)
    .where(and(eq(L.projectId, ticket.projectId), sql`lower(${L.name}) = lower(${name.trim()})`))
    .limit(1);
  if (!label) throw new ValidationError(`Project ${detail.projectKey} has no label "${name}"`);
  const [present] = await db
    .select({ id: IL.labelId })
    .from(IL)
    .where(and(eq(IL.ticketId, detail.id), eq(IL.labelId, label.id)))
    .limit(1);
  // Nothing to do; the label services would still log an activity event.
  if (Boolean(present) === add) return;
  await (add ? addLabel : removeLabel)(ctx, workspaceId, detail.key, label.id);
}

/** In-app only. Recipients who cannot view the ticket are dropped, so a rule cannot leak its title. */
export async function notifyAction(scope: ActionScope, action: AutomationAction): Promise<void> {
  const { ownerCtx: ctx, workspaceId, detail } = scope;
  const ticket = await currentTicket(workspaceId, detail.id);
  const project = { workspaceId, projectId: ticket.projectId };
  assertCan(ctx, "ticket:view", project);
  const to = String(action.to);
  let ids: (string | null)[] = [to];
  if (to === "assignee") ids = [ticket.assigneeId];
  if (to === "reporter") ids = [ticket.reporterId];
  if (to === "watchers") {
    const watchers = await db.select({ userId: IW.userId }).from(IW).where(eq(IW.ticketId, detail.id));
    ids = watchers.map((row) => row.userId);
  }
  const recipients: string[] = [];
  for (const userId of new Set(ids)) {
    if (userId && effectiveProjectRole(await loadCtxForUser(userId), project) !== null) recipients.push(userId);
  }
  if (recipients.length === 0) throw new ValidationError("Nobody to notify who can view this ticket");
  const message = await fill(scope, String(action.message), "text", 2000);
  for (const userId of recipients) {
    await notifyUser({
      userId,
      workspaceId,
      actorId: ctx.userId,
      type: "automation",
      ticketId: detail.id,
      payload: { excerpt: message, ticketTitle: ticket.title },
    });
  }
}

/** Queues the message; delivery and its retries show under the webhook's deliveries. */
export async function chatMessageAction(scope: ActionScope, action: AutomationAction): Promise<void> {
  const { ownerCtx: ctx, workspaceId, detail } = scope;
  assertCan(ctx, "workspace:manage", { workspaceId });
  const [channel] = await db
    .select({ id: WS.id, url: WS.url })
    .from(WS)
    .where(and(eq(WS.id, String(action.subscriptionId)), eq(WS.workspaceId, workspaceId)))
    .limit(1);
  const target = channel ? chatTargetFor(channel.url) : null;
  if (!channel || !target) throw new ValidationError("The chat channel no longer exists");
  const message = await fill(scope, String(action.message), target, 2000);
  await queueDelivery(channel.id, workspaceId, "automation.message", { ticketKey: detail.key, message });
}

export async function linkTicketAction({ ownerCtx, workspaceId, detail, run }: ActionScope, action: AutomationAction): Promise<void> {
  const source = action.source ?? DEFAULT_LINK.source;
  const key = source === "created" ? run.createdKey : detail.key;
  if (!key) throw new ValidationError("No ticket was created earlier in this rule to link");
  const relation = (action.relation ?? DEFAULT_LINK.relation) as LinkRelation;
  await linkTicket(ownerCtx, workspaceId, key, String(action.targetKey), relation);
}
