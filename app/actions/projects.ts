"use server";

import type { ActionResult } from "@/lib/action-result";
import { assertCan } from "@/lib/permissions/can";
import {
  archiveProjectSchema,
  createLabelSchema,
  createProjectSchema,
  deleteLabelSchema,
  renameLabelSchema,
  toggleStarSchema,
  updateProjectSchema,
} from "@/lib/projects/schemas";
import * as service from "@/lib/projects/service";
import { getScoped } from "@/lib/projects/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function createProjectAction(input: unknown): Promise<ActionResult<service.ProjectRow>> {
  return runAction(async () => {
    const data = createProjectSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "project:create", { workspaceId: data.workspaceId });
    const project = await service.create(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return project;
  });
}

export async function updateProjectSettingsAction(input: unknown): Promise<ActionResult<service.ProjectRow>> {
  return runAction(async () => {
    const data = updateProjectSchema.parse(input);
    const ctx = await requireCtx();
    const project = await getScoped(ctx, data.workspaceId, data.key);
    assertCan(ctx, "project:update", { workspaceId: project.workspaceId });
    const updated = await service.updateSettings(ctx, project.workspaceId, project.key, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function archiveProjectAction(input: unknown): Promise<ActionResult<service.ProjectRow>> {
  return runAction(async () => {
    const data = archiveProjectSchema.parse(input);
    const ctx = await requireCtx();
    const project = await getScoped(ctx, data.workspaceId, data.key);
    assertCan(ctx, "project:archive", { workspaceId: project.workspaceId });
    const archived = await service.archive(ctx, project.workspaceId, project.key);
    refreshWorkspacePages();
    return archived;
  });
}

export async function createLabelAction(input: unknown): Promise<ActionResult<service.LabelRow>> {
  return runAction(async () => {
    const data = createLabelSchema.parse(input);
    const ctx = await requireCtx();
    const project = await getScoped(ctx, data.workspaceId, data.projectKey);
    assertCan(ctx, "label:manage", { workspaceId: project.workspaceId });
    const label = await service.createLabel(ctx, project.workspaceId, project.key, data);
    refreshWorkspacePages();
    return label;
  });
}

export async function renameLabelAction(input: unknown): Promise<ActionResult<service.LabelRow>> {
  return runAction(async () => {
    const data = renameLabelSchema.parse(input);
    const ctx = await requireCtx();
    const project = await getScoped(ctx, data.workspaceId, data.projectKey);
    assertCan(ctx, "label:manage", { workspaceId: project.workspaceId });
    const label = await service.renameLabel(ctx, project.workspaceId, project.key, data.labelId, data.name);
    refreshWorkspacePages();
    return label;
  });
}

export async function deleteLabelAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = deleteLabelSchema.parse(input);
    const ctx = await requireCtx();
    const project = await getScoped(ctx, data.workspaceId, data.projectKey);
    assertCan(ctx, "label:manage", { workspaceId: project.workspaceId });
    const deleted = await service.deleteLabel(ctx, project.workspaceId, project.key, data.labelId);
    refreshWorkspacePages();
    return deleted;
  });
}

export async function toggleStarAction(input: unknown): Promise<ActionResult<{ starred: boolean }>> {
  return runAction(async () => {
    const data = toggleStarSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "project:view", { workspaceId: data.workspaceId });
    const result = await service.toggleStar(ctx, data.workspaceId, data.targetType, data.targetId);
    refreshWorkspacePages();
    return result;
  });
}
