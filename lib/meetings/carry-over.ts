import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { meetingActionItems } from "@/db/schema/meetings";
import { memberships } from "@/db/schema/workspaces";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The ids among `itemIds` that were copied into a follow-up meeting. Those originals are history. */
export async function carriedItemIds(itemIds: readonly string[], executor: Tx | typeof db = db): Promise<Set<string>> {
  if (itemIds.length === 0) return new Set();
  const rows = await executor
    .select({ from: meetingActionItems.carriedFromId })
    .from(meetingActionItems)
    .where(inArray(meetingActionItems.carriedFromId, [...itemIds]));
  return new Set(rows.flatMap((row) => row.from ?? []));
}

/**
 * Copies the unfinished, unconverted items of `sourceId` into its follow-up, keeping order and due
 * dates; an assignee who left the workspace is dropped. The source rows are locked, so an item
 * cannot be ticked off or converted while it is being carried.
 */
export async function carryOverActionItems(tx: Tx, workspaceId: string, sourceId: string, targetId: string): Promise<void> {
  const open = await tx
    .select()
    .from(meetingActionItems)
    .where(and(eq(meetingActionItems.meetingId, sourceId), isNull(meetingActionItems.ticketId), isNull(meetingActionItems.completedAt)))
    .orderBy(asc(meetingActionItems.rank), asc(meetingActionItems.createdAt), asc(meetingActionItems.id))
    .for("update");
  if (open.length === 0) return;
  const members = new Set(
    (await tx.select({ userId: memberships.userId }).from(memberships).where(eq(memberships.workspaceId, workspaceId))).map(
      (row) => row.userId,
    ),
  );
  await tx.insert(meetingActionItems).values(
    open.map((item) => ({
      meetingId: targetId,
      label: item.label,
      assigneeId: item.assigneeId && members.has(item.assigneeId) ? item.assigneeId : null,
      dueDate: item.dueDate,
      rank: item.rank,
      carriedFromId: item.id,
    })),
  );
}
