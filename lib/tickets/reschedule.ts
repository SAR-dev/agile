import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { tickets as I, ticketLinks as IK } from "@/db/schema/tickets";
import { fireTicketFieldsChanged } from "@/lib/automations/triggers";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, isOwnerIn } from "@/lib/permissions/can";
import { projectVisibleSql } from "@/lib/permissions/project-sql";
import { formatTicketKey } from "@/lib/utils";
import { ticketByKey } from "./lookup";
import { getByKey, writeEvent } from "./read-model";
import { isPlausibleIsoDate, type RescheduleTicketInput } from "./schemas";

const DAY_MS = 86_400_000;

function addDaysIso(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function assertDates(startDate: string | null, dueDate: string | null) {
  if (startDate !== null && !isPlausibleIsoDate(startDate)) {
    throw new ValidationError("Start date must be a plausible year", { startDate: "invalid" });
  }
  if (dueDate !== null && !isPlausibleIsoDate(dueDate)) {
    throw new ValidationError("Due date must be a plausible year", { dueDate: "invalid" });
  }
  if (startDate && dueDate && startDate > dueDate) {
    throw new ValidationError("Start date must be on or before the due date", { startDate: "start_after_due" });
  }
}

type Span = { start: string; end: string };

/** Canonical `blocks` edges (source blocks target) between the given tickets, workspace-scoped both ways. */
export async function listBlocksBetween(
  ctx: Ctx,
  workspaceId: string,
  ticketIds: readonly string[],
): Promise<{ sourceId: string; targetId: string }[]> {
  assertCan(ctx, "ticket:view", { workspaceId });
  if (ticketIds.length === 0) return [];
  // Restricted projects: both ends of an edge must be visible to the caller.
  const visible = isOwnerIn(ctx, workspaceId) ? undefined : projectVisibleSql(P.id, ctx.userId);
  const rows = await db
    .select({ sourceId: IK.sourceTicketId, targetId: IK.targetTicketId })
    .from(IK)
    .innerJoin(I, and(eq(IK.sourceTicketId, I.id), isNull(I.deletedAt)))
    .innerJoin(P, eq(I.projectId, P.id))
    .where(
      and(
        eq(P.workspaceId, workspaceId),
        visible,
        eq(IK.type, "blocks"),
        inArray(IK.sourceTicketId, [...ticketIds]),
        inArray(
          IK.targetTicketId,
          db
            .select({ id: I.id })
            .from(I)
            .innerJoin(P, eq(I.projectId, P.id))
            .where(and(eq(P.workspaceId, workspaceId), visible)),
        ),
      ),
    );
  return rows;
}

export type RescheduleResult = { key: string; shiftedKeys: string[] };

/**
 * Drag-to-reschedule (Gantt roadmap): move one ticket to a new span and shift
 * every dated successor (transitively along canonical `blocks` links) that
 * would start before its blocker ends by the same delta — the showcase
 * `computeShifts` semantics, recomputed server-side from the database so no
 * client-supplied successor dates are trusted. One transaction: every moved
 * ticket is written under its client-seen `updatedAt` marker, and any mismatch
 * (or a successor the caller may not edit) aborts the whole move.
 * Successors without both dates cannot shift and are left in place.
 */
export async function rescheduleTicket(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  input: Omit<RescheduleTicketInput, "workspaceId" | "key">,
): Promise<RescheduleResult> {
  const { ticket: movedRef, project: movedProject } = await ticketByKey(ctx, workspaceId, key, "ticket:edit");
  assertDates(input.startDate, input.dueDate);
  const expectedMoved = new Date(input.expectedUpdatedAt);
  if (Number.isNaN(expectedMoved.getTime())) throw new ValidationError("Invalid save marker");

  const dateChanges = new Map<string, string[]>();
  const result = await db.transaction(async (tx) => {
    const movedRows = await tx
      .select()
      .from(I)
      .where(and(eq(I.id, movedRef.id), eq(I.projectId, movedProject.id), isNull(I.deletedAt)))
      .limit(1);
    const moved = movedRows[0];
    if (!moved) throw new NotFoundError("Ticket not found");
    if (Math.trunc(moved.updatedAt.getTime()) !== Math.trunc(expectedMoved.getTime())) {
      throw new ConflictError("This ticket changed while you were editing. Reload to see the other change, then try again.");
    }

    // All blocks edges in the workspace, joined through both projects so a
    // cross-project chain is followed but never leaves the workspace.
    const src = alias(I, "src_ticket");
    const tgt = alias(I, "tgt_ticket");
    const srcProject = alias(P, "src_project");
    const tgtProject = alias(P, "tgt_project");
    const edges = await tx
      .select({ sourceId: IK.sourceTicketId, targetId: IK.targetTicketId })
      .from(IK)
      .innerJoin(src, and(eq(IK.sourceTicketId, src.id), isNull(src.deletedAt)))
      .innerJoin(srcProject, eq(src.projectId, srcProject.id))
      .innerJoin(tgt, and(eq(IK.targetTicketId, tgt.id), isNull(tgt.deletedAt)))
      .innerJoin(tgtProject, eq(tgt.projectId, tgtProject.id))
      .where(and(eq(srcProject.workspaceId, workspaceId), eq(tgtProject.workspaceId, workspaceId), eq(IK.type, "blocks")));

    const successorsOf = new Map<string, string[]>();
    const predecessorsOf = new Map<string, string[]>();
    for (const edge of edges) {
      successorsOf.set(edge.sourceId, [...(successorsOf.get(edge.sourceId) ?? []), edge.targetId]);
      predecessorsOf.set(edge.targetId, [...(predecessorsOf.get(edge.targetId) ?? []), edge.sourceId]);
    }

    const downstream = new Set<string>();
    const queue = [moved.id];
    for (let head = 0; head < queue.length; head += 1) {
      for (const nextId of successorsOf.get(queue[head] ?? "") ?? []) {
        if (!downstream.has(nextId) && nextId !== moved.id) {
          downstream.add(nextId);
          queue.push(nextId);
        }
      }
    }

    const downstreamRows = downstream.size
      ? await tx
          .select({
            id: I.id,
            projectId: I.projectId,
            number: I.number,
            reporterId: I.reporterId,
            startDate: I.startDate,
            dueDate: I.dueDate,
            updatedAt: I.updatedAt,
            projectKey: P.key,
          })
          .from(I)
          .innerJoin(P, eq(I.projectId, P.id))
          .where(and(inArray(I.id, [...downstream]), eq(P.workspaceId, workspaceId), isNull(I.deletedAt)))
      : [];
    // Plan spans in ISO dates (lexicographic order is chronological).
    const spans = new Map<string, Span>();
    spans.set(moved.id, { start: input.startDate ?? moved.startDate ?? "", end: input.dueDate ?? moved.dueDate ?? "" });
    const shiftable = new Set<string>();
    for (const row of downstreamRows) {
      if (row.startDate && row.dueDate) {
        spans.set(row.id, { start: row.startDate, end: row.dueDate });
        shiftable.add(row.id);
      }
    }
    const shifted = new Set<string>();
    for (let pass = 0; pass <= downstream.size + 1; pass += 1) {
      let changed = false;
      for (const row of downstreamRows) {
        if (!shiftable.has(row.id)) continue;
        const span = spans.get(row.id) as Span;
        for (const predId of predecessorsOf.get(row.id) ?? []) {
          const pred = spans.get(predId);
          if (!pred?.end || span.start >= pred.end) continue;
          const deltaDays = Math.round((Date.parse(`${pred.end}T00:00:00Z`) - Date.parse(`${span.start}T00:00:00Z`)) / DAY_MS);
          if (deltaDays <= 0) continue;
          span.start = addDaysIso(span.start, deltaDays);
          span.end = addDaysIso(span.end, deltaDays);
          shifted.add(row.id);
          changed = true;
        }
      }
      if (!changed) break;
    }

    const successorExpected = input.successorExpectedUpdatedAt ?? {};
    const movedSpan = spans.get(moved.id) as Span;
    const writes: {
      id: string;
      projectId: string;
      startDate: string | null;
      dueDate: string | null;
      fromStart: string | null;
      fromDue: string | null;
      expected: Date;
      key: string;
    }[] = [
      {
        id: moved.id,
        projectId: moved.projectId,
        startDate: movedSpan.start || null,
        dueDate: movedSpan.end || null,
        fromStart: moved.startDate,
        fromDue: moved.dueDate,
        expected: expectedMoved,
        key,
      },
    ];
    for (const row of downstreamRows) {
      if (!shifted.has(row.id)) continue;
      assertCan(ctx, "ticket:edit", { workspaceId, projectId: row.projectId, ownerId: row.reporterId });
      const rowKey = formatTicketKey(row.projectKey, row.number);
      const expectedRaw = successorExpected[rowKey];
      if (!expectedRaw) {
        throw new ConflictError("A successor changed while you were editing. Reload to see the other change, then try again.");
      }
      const expected = new Date(expectedRaw);
      if (Number.isNaN(expected.getTime())) throw new ValidationError("Invalid save marker");
      const span = spans.get(row.id) as Span;
      writes.push({
        id: row.id,
        projectId: row.projectId,
        startDate: span.start,
        dueDate: span.end,
        fromStart: row.startDate,
        fromDue: row.dueDate,
        expected,
        key: rowKey,
      });
    }

    for (const write of writes) {
      const updated = await tx
        .update(I)
        .set({ startDate: write.startDate, dueDate: write.dueDate })
        .where(
          and(
            eq(I.id, write.id),
            eq(I.projectId, write.projectId),
            isNull(I.deletedAt),
            sql`date_trunc('millisecond', ${I.updatedAt}) = date_trunc('millisecond', ${write.expected}::timestamptz)`,
          ),
        )
        .returning({ id: I.id });
      if (updated.length === 0) {
        throw new ConflictError("This ticket changed while you were editing. Reload to see the other change, then try again.");
      }
      const changed = [
        ...(write.fromStart !== write.startDate ? ["startDate"] : []),
        ...(write.fromDue !== write.dueDate ? ["dueDate"] : []),
      ];
      dateChanges.set(write.key, changed);
      if (write.fromStart !== write.startDate) {
        await writeEvent(tx, write.id, ctx.userId, "field_changed", { field: "startDate", from: write.fromStart, to: write.startDate });
      }
      if (write.fromDue !== write.dueDate) {
        await writeEvent(tx, write.id, ctx.userId, "field_changed", { field: "dueDate", from: write.fromDue, to: write.dueDate });
      }
    }
    return { key, shiftedKeys: writes.slice(1).map((write) => write.key) };
  });
  for (const [changedKey, fields] of dateChanges) {
    if (fields.length > 0) await fireTicketFieldsChanged(workspaceId, await getByKey(ctx, workspaceId, changedKey), fields, ctx.userId);
  }
  return result;
}
