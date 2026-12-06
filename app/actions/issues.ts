"use server";

import type { ActionResult } from "@/lib/action-result";
import {
  archiveIssueSchema,
  createIssueSchema,
  labelMutationSchema,
  setStatusSchema,
  updateIssueSchema,
  watcherSchema,
} from "@/lib/issues/schemas";
import * as service from "@/lib/issues/service";
import { assertCan } from "@/lib/permissions/can";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function createIssueAction(input: unknown): Promise<ActionResult<service.IssueDetail>> {
  return runAction(async () => {
    const data = createIssueSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:create", { workspaceId: data.workspaceId });
    const created = await service.create(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateIssueAction(input: unknown): Promise<ActionResult<service.IssueDetail>> {
  return runAction(async () => {
    const data = updateIssueSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await service.update(ctx, data.workspaceId, data.key, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function setIssueStatusAction(input: unknown): Promise<ActionResult<service.IssueDetail>> {
  return runAction(async () => {
    const data = setStatusSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await service.setStatus(ctx, data.workspaceId, data.key, data.status);
    refreshWorkspacePages();
    return updated;
  });
}

export async function archiveIssueAction(input: unknown): Promise<ActionResult<service.IssueDetail>> {
  return runAction(async () => {
    const data = archiveIssueSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const archived = await service.archive(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return archived;
  });
}

export async function toggleWatcherAction(input: unknown): Promise<ActionResult<service.IssueDetail>> {
  return runAction(async () => {
    const data = watcherSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await service.toggleWatcher(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return updated;
  });
}

export async function addIssueLabelAction(input: unknown): Promise<ActionResult<service.IssueDetail>> {
  return runAction(async () => {
    const data = labelMutationSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await service.addLabel(ctx, data.workspaceId, data.key, data.labelId);
    refreshWorkspacePages();
    return updated;
  });
}

export async function removeIssueLabelAction(input: unknown): Promise<ActionResult<service.IssueDetail>> {
  return runAction(async () => {
    const data = labelMutationSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await service.removeLabel(ctx, data.workspaceId, data.key, data.labelId);
    refreshWorkspacePages();
    return updated;
  });
}
