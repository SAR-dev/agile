"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import {
  archiveIssueSchema,
  createIssueOptionsSchema,
  createIssueSchema,
  issueKeySchema,
  labelMutationSchema,
  linkIssueSchema,
  searchIssuesSchema,
  setStatusSchema,
  unlinkIssueSchema,
  updateIssueSchema,
  watcherSchema,
} from "@/lib/issues/schemas";
import * as service from "@/lib/issues/service";
import { getIssueViewData, type IssueViewData } from "@/lib/issues/view-data";
import { assertCan } from "@/lib/permissions/can";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

const issueViewSchema = z.object({ workspaceId: z.uuid(), key: issueKeySchema });

/**
 * One loader for both containers: the full page loads it during render, the side
 * sheet loads it on open. Same data, same component, no drift.
 */
export async function getIssueViewAction(input: unknown): Promise<ActionResult<IssueViewData>> {
  return runAction(async () => {
    const data = issueViewSchema.parse(input);
    const ctx = await requireCtx();
    return getIssueViewData(ctx, data.workspaceId, data.key);
  });
}

/** Members, sprints, labels and parents for the create dialog; refetched on open. */
export async function createIssueOptionsAction(input: unknown): Promise<ActionResult<service.CreateIssueOptions>> {
  return runAction(async () => {
    const data = createIssueOptionsSchema.parse(input);
    const ctx = await requireCtx();
    return service.createIssueOptions(ctx, data.workspaceId, data.projectKey);
  });
}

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
    revalidatePath("/w/[ws]/issues/[KEY-N]", "page");
    revalidatePath("/w/[ws]/p/[key]/board", "page");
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

export async function createIssueLinkAction(input: unknown): Promise<ActionResult<service.IssueDetail>> {
  return runAction(async () => {
    const data = linkIssueSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await service.linkIssue(ctx, data.workspaceId, data.key, data.targetKey, data.relation);
    refreshWorkspacePages();
    return updated;
  });
}

export async function removeIssueLinkAction(input: unknown): Promise<ActionResult<service.IssueDetail>> {
  return runAction(async () => {
    const data = unlinkIssueSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await service.unlinkIssue(ctx, data.workspaceId, data.key, data.targetId, data.relation);
    refreshWorkspacePages();
    return updated;
  });
}

export async function searchLinkableIssuesAction(input: unknown): Promise<ActionResult<service.LinkableIssue[]>> {
  return runAction(async () => {
    const data = searchIssuesSchema.parse(input);
    const ctx = await requireCtx();
    return service.searchIssues(ctx, data.workspaceId, data.query);
  });
}
