import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/index";
import { ticketTypes as IT, statusTransitions as ST, statuses as STATUSES } from "@/db/schema/workspaces";
import { one } from "@/lib/db/one";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import type { Tx } from "@/lib/tickets/types";

/** Ticket fields a transition may require to hold a value before the status may change (D2). */
export { TRANSITION_REQUIRED_FIELDS, type TransitionRequiredField } from "./transition-required-fields";

import { TRANSITION_REQUIRED_FIELDS } from "./transition-required-fields";

export type StatusTransitionView = {
  id: string;
  typeId: string;
  fromStatusId: string;
  toStatusId: string;
  fromKey: string;
  toKey: string;
  requiredFields: string[];
};

export type TransitionEdgeInput = { fromStatusId: string; toStatusId: string; requiredFields?: string[] };

const FromStatus = alias(STATUSES, "from_status");
const ToStatus = alias(STATUSES, "to_status");

const COLUMNS = {
  id: ST.id,
  typeId: ST.typeId,
  fromStatusId: ST.fromStatusId,
  toStatusId: ST.toStatusId,
  fromKey: FromStatus.key,
  toKey: ToStatus.key,
  requiredFields: ST.requiredFields,
};

async function typeScoped(workspaceId: string, typeId: string) {
  const row = await one(
    db
      .select({ id: IT.id })
      .from(IT)
      .where(and(eq(IT.id, typeId), eq(IT.workspaceId, workspaceId)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Ticket type not found");
  return row;
}

/** All transition edges in the workspace, joined to status keys for the matrix editor. */
export async function listTransitions(ctx: Ctx, workspaceId: string): Promise<StatusTransitionView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const rows = await db
    .select(COLUMNS)
    .from(ST)
    .innerJoin(FromStatus, eq(FromStatus.id, ST.fromStatusId))
    .innerJoin(ToStatus, eq(ToStatus.id, ST.toStatusId))
    .where(eq(ST.workspaceId, workspaceId))
    .orderBy(asc(ST.createdAt));
  return rows.map((row) => ({ ...row, requiredFields: row.requiredFields ?? [] }));
}

/**
 * Replaces one type's transition set (D2). An empty set restores the
 * unrestricted legacy behaviour for that type. Statuses must belong to the
 * workspace, edges cannot be self-transitions, and required fields must be
 * from the allowed list.
 */
export async function setTransitions(
  ctx: Ctx,
  workspaceId: string,
  typeId: string,
  edges: TransitionEdgeInput[],
): Promise<StatusTransitionView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const type = await typeScoped(workspaceId, typeId);
  const seen = new Set<string>();
  const normalized = edges.map((edge) => {
    if (edge.fromStatusId === edge.toStatusId) {
      throw new ValidationError("A transition cannot point at the same status", { transitions: "invalid" });
    }
    const key = `${edge.fromStatusId}→${edge.toStatusId}`;
    if (seen.has(key)) throw new ValidationError("Duplicate transition edge", { transitions: "invalid" });
    seen.add(key);
    const requiredFields = [...new Set(edge.requiredFields ?? [])];
    for (const field of requiredFields) {
      if (!(TRANSITION_REQUIRED_FIELDS as readonly string[]).includes(field)) {
        throw new ValidationError(`Unknown required field: ${field}`, { transitions: "invalid" });
      }
    }
    return { fromStatusId: edge.fromStatusId, toStatusId: edge.toStatusId, requiredFields };
  });
  if (normalized.length > 0) {
    const ids = [...new Set(normalized.flatMap((edge) => [edge.fromStatusId, edge.toStatusId]))];
    const found = await db
      .select({ id: STATUSES.id })
      .from(STATUSES)
      .where(and(eq(STATUSES.workspaceId, workspaceId), inArray(STATUSES.id, ids)));
    if (found.length !== ids.length) {
      throw new ValidationError("Transition statuses must belong to this workspace", { transitions: "invalid" });
    }
  }
  await db.transaction(async (tx) => {
    // Serialize concurrent transition rewrites for the same type.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`status-transitions:${type.id}`}))`);
    await tx.delete(ST).where(eq(ST.typeId, type.id));
    if (normalized.length > 0) {
      await tx.insert(ST).values(normalized.map((edge) => ({ workspaceId, typeId: type.id, ...edge })));
    }
  });
  const all = await listTransitions(ctx, workspaceId);
  return all.filter((row) => row.typeId === type.id);
}

/** Raw edges for one type, callable inside the update() transaction (D2 enforcement). */
export async function transitionsForType(tx: Tx, typeId: string) {
  return tx
    .select({ fromStatusId: ST.fromStatusId, toStatusId: ST.toStatusId, requiredFields: ST.requiredFields })
    .from(ST)
    .where(eq(ST.typeId, typeId));
}
