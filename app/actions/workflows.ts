"use server";

import { z } from "zod";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import {
  assignWorkflow,
  createWorkflow,
  deleteWorkflow,
  previewAssignment,
  previewWorkflowUpdate,
  updateWorkflow,
  workflowInputSchema,
} from "@/lib/workspaces/workflows";
import { defineAction } from "./_define";
import { refreshWorkspacePages } from "./_result";

const scope = z.object({ workspaceId: z.uuid() });
const mapping = z.record(z.uuid(), z.uuid()).optional();
const contents = scope.extend({ id: z.uuid(), workflow: workflowInputSchema });
const assignment = scope.extend({ projectId: z.uuid(), typeId: z.uuid().nullable(), workflowId: z.uuid().nullable() });

const owner = (ctx: Ctx, data: { workspaceId: string }) => assertCan(ctx, "workspace:manage", { workspaceId: data.workspaceId });
const shared = { authorize: owner, workspaceId: (data: { workspaceId: string }) => data.workspaceId };

export const createWorkflowAction = defineAction({
  ...shared,
  name: "workflows.create",
  schema: scope.extend({ workflow: workflowInputSchema }),
  run: async (ctx, data) => {
    const created = await createWorkflow(ctx, data.workspaceId, data.workflow);
    refreshWorkspacePages();
    return created;
  },
});

export const previewWorkflowUpdateAction = defineAction({
  ...shared,
  name: "workflows.previewUpdate",
  schema: contents,
  run: (ctx, data) => previewWorkflowUpdate(ctx, data.workspaceId, data.id, data.workflow),
});

export const updateWorkflowAction = defineAction({
  ...shared,
  name: "workflows.update",
  schema: contents.extend({ mapping }),
  run: async (ctx, data) => {
    const saved = await updateWorkflow(ctx, data.workspaceId, data.id, data.workflow, data.mapping);
    refreshWorkspacePages();
    return saved;
  },
});

export const deleteWorkflowAction = defineAction({
  ...shared,
  name: "workflows.delete",
  schema: scope.extend({ id: z.uuid() }),
  run: async (ctx, data) => {
    await deleteWorkflow(ctx, data.workspaceId, data.id);
    refreshWorkspacePages();
    return null;
  },
});

export const previewAssignmentAction = defineAction({
  ...shared,
  name: "workflows.previewAssignment",
  schema: assignment,
  run: (ctx, { workspaceId, ...input }) => previewAssignment(ctx, workspaceId, input),
});

export const assignWorkflowAction = defineAction({
  ...shared,
  name: "workflows.assign",
  schema: assignment.extend({ mapping }),
  run: async (ctx, { workspaceId, mapping: statusMapping, ...input }) => {
    await assignWorkflow(ctx, workspaceId, input, statusMapping);
    refreshWorkspacePages();
    return null;
  },
});
