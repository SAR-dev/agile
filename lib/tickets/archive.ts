import { and, eq, isNull } from "drizzle-orm";
import type { db } from "@/db/index";
import { tickets as I } from "@/db/schema/tickets";
import { ticketTypes as IT } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { recordSprintLeave } from "@/lib/sprints/history";
import { now } from "@/lib/time";
import { lockProjectHierarchy } from "./locks";
import { writeEvent } from "./read-model";
import type { Tx } from "./types";

async function liveChildren(executor: Tx | typeof db, ticketId: string) {
  return executor
    .select({ id: I.id, parentRule: IT.parentRule })
    .from(I)
    .innerJoin(IT, eq(IT.id, I.typeId))
    .where(and(eq(I.parentId, ticketId), isNull(I.deletedAt)));
}

/** A subtask cannot exist without a parent, so a ticket with live subtasks cannot be archived. */
export async function assertNoSubtasks(executor: Tx | typeof db, ticketId: string) {
  const count = (await liveChildren(executor, ticketId)).filter((child) => child.parentRule === "subtask").length;
  if (count > 0) throw new ValidationError({ key: "ticketHasSubtasks", values: { count } });
}

/**
 * Soft-deletes a ticket: refused while it has live subtasks, and its other live
 * children are detached, each with its old parent recorded in its activity.
 */
export async function archiveInTx(
  tx: Tx,
  actorId: string,
  projectId: string,
  ticketId: string,
  extra: { inTriage?: false } = {},
): Promise<void> {
  // Hierarchy first: holds off a subtask being added between the check and the delete.
  await lockProjectHierarchy(tx, projectId);
  await assertNoSubtasks(tx, ticketId);
  // History lock before any row lock, the same order as update() and sprint completion.
  await recordSprintLeave(tx, ticketId);
  for (const child of await liveChildren(tx, ticketId)) {
    await tx.update(I).set({ parentId: null }).where(eq(I.id, child.id));
    await writeEvent(tx, child.id, actorId, "field_changed", { field: "parentId", from: ticketId, to: null });
  }
  await tx
    .update(I)
    .set({ deletedAt: now(), ...extra })
    .where(and(eq(I.id, ticketId), eq(I.projectId, projectId), isNull(I.deletedAt)));
  await writeEvent(tx, ticketId, actorId, "field_changed", { field: "deleted", from: false, to: true });
}
