"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { completeSprint, createSprint, deleteSprint, startSprint, updateSprint } from "@/lib/sprints/lifecycle";
import type { CompleteSprintResult, SprintStats } from "@/lib/sprints/types";
import { requireCtx, runAction } from "./_result";

const projectKey = z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/);
const scope = z.object({ workspaceId: z.uuid(), projectKey });
const sprintRef = scope.extend({ sprintId: z.uuid() });

const sprintFields = z.object({
  name: z.string().min(1).max(80),
  goal: z.string().max(2000).nullable().optional(),
  startDate: z.iso.date().nullable().optional(),
  endDate: z.iso.date().nullable().optional(),
});

const createSprintSchema = scope.extend(sprintFields.shape);
const updateSprintSchema = sprintRef.extend({ ...sprintFields.partial().shape, name: z.string().min(1).max(80) });
const completeSprintSchema = sprintRef.extend({
  destination: z.enum(["backlog", "next_sprint", "new_sprint"]),
  nextSprintId: z.uuid().optional(),
  newSprintName: z.string().min(1).max(80).optional(),
});

/** Plan a sprint (`planned`). */
export async function createSprintAction(input: unknown): Promise<ActionResult<SprintStats>> {
  return runAction(async () => {
    const data = createSprintSchema.parse(input);
    const ctx = await requireCtx();
    return createSprint(ctx, data.workspaceId, data.projectKey, data);
  });
}

export async function updateSprintAction(input: unknown): Promise<ActionResult<SprintStats>> {
  return runAction(async () => {
    const data = updateSprintSchema.parse(input);
    const ctx = await requireCtx();
    return updateSprint(ctx, data.workspaceId, data.projectKey, data.sprintId, data);
  });
}

export async function deleteSprintAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = sprintRef.parse(input);
    const ctx = await requireCtx();
    return deleteSprint(ctx, data.workspaceId, data.projectKey, data.sprintId);
  });
}

/** `planned → active`; only one active sprint per project. */
export async function startSprintAction(input: unknown): Promise<ActionResult<SprintStats>> {
  return runAction(async () => {
    const data = sprintRef.parse(input);
    const ctx = await requireCtx();
    return startSprint(ctx, data.workspaceId, data.projectKey, data.sprintId);
  });
}

/** `active → completed`, moving unfinished tickets and recording `sprint_ticket_history`. */
export async function completeSprintAction(input: unknown): Promise<ActionResult<CompleteSprintResult>> {
  return runAction(async () => {
    const data = completeSprintSchema.parse(input);
    const ctx = await requireCtx();
    return completeSprint(ctx, data.workspaceId, data.projectKey, data.sprintId, data);
  });
}
