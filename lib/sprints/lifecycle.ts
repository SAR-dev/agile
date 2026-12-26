import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { sprintTicketHistory as H, sprints as S } from "@/db/schema/sprints";
import { tickets as I } from "@/db/schema/tickets";
import { statuses as ST } from "@/db/schema/workspaces";
import { fireSprintCompleted } from "@/lib/automations/triggers";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { lockSprintHistory } from "./history";
import { listForProject } from "./queries";
import { projectScoped, sprintScoped } from "./scoped";
import type { CompleteSprintInput, CompleteSprintResult, SprintInput, SprintStats } from "./types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalize(input: SprintInput): { name: string; goal: string | null; startDate: string | null; endDate: string | null } {
  const name = input.name.trim();
  if (!name) throw new ValidationError("Sprint name is required", { name: "required" });
  if (name.length > 80) throw new ValidationError("Sprint name must be 80 characters or fewer", { name: "too_long" });
  const date = (value: string | null | undefined, field: string) => {
    if (!value) return null;
    if (!DATE_RE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
      throw new ValidationError("That is not a date", { [field]: "invalid" });
    }
    return value;
  };
  const startDate = date(input.startDate, "startDate");
  const endDate = date(input.endDate, "endDate");
  if (startDate && endDate && startDate > endDate) {
    throw new ValidationError("The end date is before the start date", { endDate: "invalid" });
  }
  return { name, goal: input.goal?.trim() || null, startDate, endDate };
}

async function statsOf(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string): Promise<SprintStats> {
  const rows = await listForProject(ctx, workspaceId, projectKey);
  const found = rows.find((row) => row.id === sprintId);
  if (!found) throw new NotFoundError("Sprint not found");
  return found;
}

/** Plan a sprint. New sprints always start as `planned`. */
export async function createSprint(ctx: Ctx, workspaceId: string, projectKey: string, input: SprintInput): Promise<SprintStats> {
  const project = await projectScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "sprint:create", { workspaceId, projectId: project.id });
  const values = normalize(input);
  const [row] = await db
    .insert(S)
    .values({ projectId: project.id, ...values })
    .returning({ id: S.id });
  if (!row) throw new NotFoundError("Sprint could not be created");
  return statsOf(ctx, workspaceId, projectKey, row.id);
}

/** Rename or re-date a sprint; state changes only through start and complete. */
export async function updateSprint(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  sprintId: string,
  input: SprintInput,
): Promise<SprintStats> {
  const { project, sprint } = await sprintScoped(ctx, workspaceId, projectKey, sprintId);
  assertCan(ctx, "sprint:manage", { workspaceId, projectId: project.id });
  if (sprint.state === "completed") throw new ValidationError("A completed sprint cannot be edited");
  // Claim-guarded: a concurrent completion after the check above must win.
  const [updatedRow] = await db
    .update(S)
    .set(normalize(input))
    .where(and(eq(S.id, sprint.id), sql`${S.state} <> 'completed'`))
    .returning({ id: S.id });
  if (!updatedRow) throw new ValidationError("A completed sprint cannot be edited");
  return statsOf(ctx, workspaceId, projectKey, sprint.id);
}

/** Only a sprint that never ran can be deleted; tickets are never deleted with it. */
export async function deleteSprint(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string): Promise<{ id: string }> {
  const { project, sprint } = await sprintScoped(ctx, workspaceId, projectKey, sprintId);
  assertCan(ctx, "sprint:manage", { workspaceId, projectId: project.id });
  if (sprint.state !== "planned") throw new ValidationError("Only a sprint that has not started can be deleted");
  // Single-statement guard: state and emptiness are re-checked by the
  // DELETE itself, so an ticket landing in the sprint concurrently cannot
  // be silently nulled by the FK action.
  const [deleted] = await db
    .delete(S)
    .where(
      and(
        eq(S.id, sprint.id),
        eq(S.state, "planned"),
        sql`not exists (select 1 from "tickets" where "tickets"."sprint_id" = ${S.id} and "tickets"."deleted_at" is null)`,
      ),
    )
    .returning({ id: S.id });
  if (!deleted) {
    const [assigned] = await db
      .select({ id: I.id })
      .from(I)
      .where(and(eq(I.sprintId, sprint.id), isNull(I.deletedAt)))
      .limit(1);
    if (assigned) throw new ValidationError("Move its tickets out of the sprint before deleting it", { sprintId: "not_empty" });
    throw new ValidationError("Only a sprint that has not started can be deleted");
  }
  return { id: sprint.id };
}

/** `planned → active`. One active sprint per project, by design. */
export async function startSprint(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string): Promise<SprintStats> {
  const { project, sprint } = await sprintScoped(ctx, workspaceId, projectKey, sprintId);
  assertCan(ctx, "sprint:start", { workspaceId, projectId: project.id });
  if (sprint.state === "completed") throw new ValidationError("That sprint is already completed");
  if (sprint.state !== "active") {
    const [active] = await db
      .select({ id: S.id, name: S.name })
      .from(S)
      .where(and(eq(S.projectId, project.id), eq(S.state, "active")))
      .limit(1);
    if (active) throw new ValidationError(`"${active.name}" is already active. Complete it first.`, { state: "conflict" });
    try {
      // Claim-guarded transition: a sprint completed by a concurrent caller
      // after the checks above must not be resurrected to active.
      const [claimed] = await db
        .update(S)
        .set({ state: "active", startedAt: now() })
        .where(and(eq(S.id, sprint.id), eq(S.state, "planned")))
        .returning({ id: S.id });
      if (!claimed) {
        const [fresh] = await db.select({ state: S.state }).from(S).where(eq(S.id, sprint.id)).limit(1);
        if (fresh?.state === "completed") throw new ValidationError("That sprint is already completed");
        if (fresh?.state === "active") return statsOf(ctx, workspaceId, projectKey, sprint.id);
        throw new ValidationError("That sprint is already completed");
      }
    } catch (error) {
      if (error instanceof ValidationError) throw error;
      // Lost a concurrent-start race against the partial unique index: name the winner.
      if ((error as { cause?: { code?: string } }).cause?.code === "23505") {
        const [winner] = await db
          .select({ name: S.name })
          .from(S)
          .where(and(eq(S.projectId, project.id), eq(S.state, "active")))
          .limit(1);
        throw new ValidationError(
          winner ? `"${winner.name}" is already active. Complete it first.` : "Another sprint is already active. Complete it first.",
          { state: "conflict" },
        );
      }
      throw error;
    }
  }
  return statsOf(ctx, workspaceId, projectKey, sprint.id);
}

/**
 * `active → completed`. Unfinished tickets move to the backlog, an existing sprint or
 * a brand-new one, and every ticket in the sprint gets its `sprint_ticket_history` row
 * closed with an outcome — that table is what velocity and the burndown read.
 */
export async function completeSprint(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  sprintId: string,
  input: CompleteSprintInput,
): Promise<CompleteSprintResult> {
  const { project, sprint } = await sprintScoped(ctx, workspaceId, projectKey, sprintId);
  assertCan(ctx, "sprint:complete", { workspaceId, projectId: project.id });
  if (sprint.state === "completed") throw new ValidationError("That sprint is already completed");
  if (sprint.state !== "active") throw new ValidationError("Start the sprint before completing it");

  const stamp = now();
  // Destination creation and the member snapshot live INSIDE the completion
  // transaction: a failure cannot leave an orphan sprint or stale outcomes.
  const result = await db.transaction(async (tx) => {
    // Claim the sprint inside the transaction: only the caller whose
    // active -> completed update lands proceeds. A concurrent retry sees
    // zero claimed rows and fails instead of moving tickets twice, writing
    // duplicate history and firing the completion automation again.
    const [claimed] = await tx
      .update(S)
      .set({ state: "completed", completedAt: stamp })
      .where(and(eq(S.id, sprint.id), eq(S.state, "active")))
      .returning({ id: S.id });
    if (!claimed) throw new ValidationError("That sprint is already completed");

    let targetSprintId: string | null = null;
    if (input.destination === "next_sprint") {
      if (!input.nextSprintId) throw new ValidationError("Choose the sprint to move unfinished tickets to", { nextSprintId: "required" });
      const [target] = await tx
        .select({ id: S.id, state: S.state })
        .from(S)
        .where(and(eq(S.id, input.nextSprintId), eq(S.projectId, project.id)))
        .limit(1)
        .for("share");
      if (!target) throw new NotFoundError("Sprint not found");
      if (target.state === "completed") throw new ValidationError("A completed sprint cannot receive tickets");
      targetSprintId = target.id;
    } else if (input.destination === "new_sprint") {
      const values = normalize({ name: input.newSprintName ?? `${sprint.name} follow-up` });
      const [created] = await tx
        .insert(S)
        .values({ projectId: project.id, ...values })
        .returning({ id: S.id });
      if (!created) throw new NotFoundError("Sprint could not be created");
      targetSprintId = created.id;
    }

    // Take the same per-ticket locks as update(), then the rows, so no ticket can
    // change sprint or status between the snapshot and the history writes. No
    // ticket can join meanwhile: joining locks the sprint row claimed above.
    const candidates = await tx
      .select({ id: I.id })
      .from(I)
      .where(and(eq(I.sprintId, sprint.id), isNull(I.deletedAt)));
    const candidateIds = candidates.map((ticket) => ticket.id);
    await lockSprintHistory(tx, candidateIds);
    await tx.select({ id: I.id }).from(I).where(inArray(I.id, candidateIds)).orderBy(I.id).for("update");

    // Read in a new statement, after the locks, to see what concurrent writers committed.
    const members = await tx
      .select({ id: I.id, category: ST.category, estimate: I.estimate })
      .from(I)
      .innerJoin(ST, eq(ST.id, I.statusId))
      .where(and(eq(I.sprintId, sprint.id), isNull(I.deletedAt)));
    const unfinished = members.filter((ticket) => ticket.category !== "done");

    if (unfinished.length > 0) {
      await tx
        .update(I)
        .set({ sprintId: targetSprintId })
        .where(
          and(
            eq(I.sprintId, sprint.id),
            inArray(
              I.id,
              unfinished.map((ticket) => ticket.id),
            ),
            isNull(I.deletedAt),
          ),
        );
    }
    const incompleteOutcome: "incomplete_to_backlog" | "incomplete_to_sprint" =
      input.destination === "backlog" ? "incomplete_to_backlog" : "incomplete_to_sprint";
    const memberIds = members.map((ticket) => ticket.id);
    // Set-based close of every open history row for this sprint's tickets.
    const closed = await tx
      .update(H)
      .set({
        removedAt: stamp,
        outcome: sql`case when ${ST.category} = 'done' then 'completed'::sprint_outcome else ${incompleteOutcome}::sprint_outcome end`,
        estimateAtEnd: I.estimate,
      })
      .from(I)
      .innerJoin(ST, eq(ST.id, I.statusId))
      .where(and(eq(H.sprintId, sprint.id), eq(H.ticketId, I.id), inArray(I.id, memberIds), isNull(H.removedAt)))
      .returning({ ticketId: H.ticketId });
    const closedIds = new Set(closed.map((row) => row.ticketId));
    // Tickets assigned before history existed (or straight from the seed): one
    // batched insert for the ones without an open row to close.
    const missing = members.filter((ticket) => !closedIds.has(ticket.id));
    if (missing.length > 0) {
      await tx.insert(H).values(
        missing.map((ticket) => ({
          sprintId: sprint.id,
          ticketId: ticket.id,
          addedAt: sprint.startedAt ?? sprint.createdAt,
          removedAt: stamp,
          outcome: (ticket.category === "done" ? "completed" : incompleteOutcome) as
            | "completed"
            | "incomplete_to_backlog"
            | "incomplete_to_sprint",
          estimateAtAdd: ticket.estimate,
          estimateAtEnd: ticket.estimate,
        })),
      );
    }
    // Open destination history for rolled-over tickets (after the old rows
    // above are closed, so closing open rows below cannot clobber the outcomes
    // just written): burndown/velocity then see the work arrive in the target
    // sprint at rollover time.
    if (targetSprintId && unfinished.length > 0) {
      const rolloverIds = unfinished.map((ticket) => ticket.id);
      // Mirrors recordSprintJoin's close-all-open step for legacy rows, once.
      await tx
        .update(H)
        .set({ removedAt: stamp })
        .where(and(inArray(H.ticketId, rolloverIds), isNull(H.removedAt)));
      await tx.insert(H).values(
        unfinished.map((ticket) => ({
          sprintId: targetSprintId,
          ticketId: ticket.id,
          addedAt: stamp,
          estimateAtAdd: ticket.estimate,
        })),
      );
    }
    return {
      sprintId: sprint.id,
      completed: members.length - unfinished.length,
      moved: unfinished.length,
      targetSprintId,
    };
  });

  await fireSprintCompleted(workspaceId, { ...result, name: sprint.name, projectKey });
  return result;
}
