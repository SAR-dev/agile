import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { meetingActionItems } from "@/db/schema/meetings";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { assertCanEditMeeting, assertNotArchived, meetingById, validateAssignee } from "./access";
import { carriedItemIds } from "./carry-over";
import { getMeeting } from "./read";
import type { UpdateActionItemInput } from "./schemas";
import type { MeetingDetailView } from "./types";

export async function addActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; label: string; assigneeId?: string | null; dueDate?: string | null },
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId);
  assertNotArchived(meeting);
  await db.transaction(async (tx) => {
    if (input.assigneeId) {
      await validateAssignee(tx, workspaceId, input.assigneeId);
    }
    await lockActionItemRanks(tx, meeting.id);
    const [last] = await tx
      .select({ rank: meetingActionItems.rank })
      .from(meetingActionItems)
      .where(eq(meetingActionItems.meetingId, meeting.id))
      .orderBy(desc(meetingActionItems.rank))
      .limit(1);
    await tx.insert(meetingActionItems).values({
      meetingId: meeting.id,
      label: input.label.trim(),
      assigneeId: input.assigneeId ?? null,
      dueDate: input.dueDate ?? null,
      rank: rankBetween(last?.rank ?? null, null),
    });
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}

/**
 * Edit an action item's label. Only items that are still open can change: once
 * converted, the label is the ticket's title at the time and the ticket is the
 * record, so editing the item would silently diverge from it. The row is locked
 * so an edit cannot race a conversion.
 */
export async function updateActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: Omit<UpdateActionItemInput, "workspaceId">,
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId);
  assertNotArchived(meeting);
  await db.transaction(async (tx) => {
    const item = await lockOpenActionItem(tx, meeting.id, input.actionItemId);
    // An unchanged assignee who has since been deactivated must not block other edits.
    if (input.assigneeId && input.assigneeId !== item.assigneeId) {
      await validateAssignee(tx, workspaceId, input.assigneeId);
    }
    const patch: Partial<typeof meetingActionItems.$inferInsert> = {};
    if (input.label !== undefined) patch.label = input.label.trim();
    if (input.assigneeId !== undefined) patch.assigneeId = input.assigneeId;
    if (input.dueDate !== undefined) patch.dueDate = input.dueDate;
    if (Object.keys(patch).length > 0) {
      await tx.update(meetingActionItems).set(patch).where(eq(meetingActionItems.id, item.id));
    }
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}

/** Remove an open action item (converted items are kept: they are the link to their ticket). */
export async function deleteActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; actionItemId: string },
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId);
  assertNotArchived(meeting);
  await db.transaction(async (tx) => {
    const item = await lockOpenActionItem(tx, meeting.id, input.actionItemId);
    await tx.delete(meetingActionItems).where(eq(meetingActionItems.id, item.id));
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A carried item lives on in the next meeting; changing the original would count it twice. */
export async function assertNotCarried(tx: Tx, actionItemId: string) {
  if ((await carriedItemIds([actionItemId], tx)).size > 0) {
    throw new ValidationError({ key: "meetings.actionItemCarried" }, { actionItem: "carried" });
  }
}

/** Serializes rank allocation within a meeting. Take it before locking an item row. */
async function lockActionItemRanks(tx: Tx, meetingId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`meeting-ranks:${meetingId}`}))`);
}

async function lockOpenActionItem(tx: Tx, meetingId: string, actionItemId: string) {
  const [item] = await tx
    .select()
    .from(meetingActionItems)
    .where(and(eq(meetingActionItems.id, actionItemId), eq(meetingActionItems.meetingId, meetingId)))
    .limit(1)
    .for("update");
  if (!item) throw new NotFoundError({ key: "meetings.actionItemNotFound" });
  if (item.ticketId) {
    throw new ValidationError({ key: "meetings.actionItemConverted" }, { actionItem: "converted" });
  }
  await assertNotCarried(tx, item.id);
  return item;
}

/** Tick an open action item off, or reopen it. */
export async function setActionItemDone(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; actionItemId: string; done: boolean },
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId);
  assertNotArchived(meeting);
  await db.transaction(async (tx) => {
    const item = await lockOpenActionItem(tx, meeting.id, input.actionItemId);
    await tx
      .update(meetingActionItems)
      .set({ completedAt: input.done ? sql`coalesce(${meetingActionItems.completedAt}, now())` : null })
      .where(eq(meetingActionItems.id, item.id));
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}

/** Reorder an open action item one step (idea E). Converted items keep their place. */
export async function moveActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; actionItemId: string; direction: "up" | "down" },
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId);
  assertNotArchived(meeting);
  await db.transaction(async (tx) => {
    await lockActionItemRanks(tx, meeting.id);
    const item = await lockOpenActionItem(tx, meeting.id, input.actionItemId);
    const rows = await tx
      .select({ id: meetingActionItems.id, rank: meetingActionItems.rank })
      .from(meetingActionItems)
      .where(eq(meetingActionItems.meetingId, meeting.id))
      .orderBy(asc(meetingActionItems.rank), asc(meetingActionItems.createdAt), asc(meetingActionItems.id));
    const index = rows.findIndex((r) => r.id === item.id);
    const target = input.direction === "up" ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= rows.length) return;
    const rest = rows.filter((r) => r.id !== item.id);
    const prev = rest[target - 1]?.rank ?? null;
    const next = rest[target]?.rank ?? null;
    await tx
      .update(meetingActionItems)
      .set({ rank: rankBetween(prev, next) })
      .where(eq(meetingActionItems.id, item.id));
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}

/**
 * Drop an open action item next to another one (idea E, drag-and-drop).
 *
 * Exactly one neighbour is named: `beforeId` puts the item immediately above
 * that row, `afterId` immediately below it (use `afterId` of the last row to
 * move to the end). Converted items may be a neighbour but never the dragged
 * item, so they keep their place like in `moveActionItem`. Only the dragged
 * row's rank is rewritten.
 */
export async function reorderActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; actionItemId: string; beforeId?: string; afterId?: string },
): Promise<MeetingDetailView> {
  if (Boolean(input.beforeId) === Boolean(input.afterId)) {
    throw new ValidationError({ key: "meetings.reorderTarget" }, { target: "exactlyOne" });
  }
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId);
  assertNotArchived(meeting);
  await db.transaction(async (tx) => {
    await lockActionItemRanks(tx, meeting.id);
    const item = await lockOpenActionItem(tx, meeting.id, input.actionItemId);
    const rest = (
      await tx
        .select({ id: meetingActionItems.id, rank: meetingActionItems.rank })
        .from(meetingActionItems)
        .where(eq(meetingActionItems.meetingId, meeting.id))
        .orderBy(asc(meetingActionItems.rank), asc(meetingActionItems.createdAt), asc(meetingActionItems.id))
    ).filter((r) => r.id !== item.id);
    const neighbourId = input.beforeId ?? input.afterId;
    const at = rest.findIndex((r) => r.id === neighbourId);
    // Unknown, foreign-meeting and self targets all land here.
    if (at === -1) throw new NotFoundError({ key: "meetings.actionItemNotFound" });
    const insertAt = input.beforeId ? at : at + 1;
    const prev = rest[insertAt - 1]?.rank ?? null;
    const next = rest[insertAt]?.rank ?? null;
    await tx
      .update(meetingActionItems)
      .set({ rank: rankBetween(prev, next) })
      .where(eq(meetingActionItems.id, item.id));
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}
