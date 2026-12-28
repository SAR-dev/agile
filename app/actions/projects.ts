"use server";

import type { ActionResult } from "@/lib/action-result";
import { assertCan } from "@/lib/permissions/can";
import { type AccessRequestView, decideAccessRequest, requestProjectAccess } from "@/lib/projects/access-requests";
import { type ComponentView, createComponent, deleteComponent, updateComponent } from "@/lib/projects/components";
import { archiveField, createField, type ProjectFieldView, reorderFields, restoreField, updateField } from "@/lib/projects/fields";
import { confirmIconUpload, requestIconUpload, setProjectIcon } from "@/lib/projects/icon-service";
import {
  type BulkMemberResult,
  bulkSetProjectMembers,
  copyProjectTeam,
  setProjectMember,
  setProjectRestricted,
} from "@/lib/projects/members";
import { createRelease, type ReleaseView, updateRelease } from "@/lib/projects/releases";
import {
  applyRolePresetSchema,
  archiveProjectSchema,
  bulkProjectMembersSchema,
  componentTargetSchema,
  confirmIconUploadSchema,
  copyProjectTeamSchema,
  createComponentSchema,
  createFieldSchema,
  createLabelSchema,
  createProjectSchema,
  createProjectTemplateSchema,
  createReleaseSchema,
  decideAccessRequestSchema,
  deleteLabelSchema,
  deleteProjectTemplateSchema,
  fieldTargetSchema,
  renameLabelSchema,
  reorderFieldsSchema,
  requestIconUploadSchema,
  requestProjectAccessSchema,
  setProjectChatNameSchema,
  setProjectIconSchema,
  setProjectMemberSchema,
  setProjectRestrictedSchema,
  toggleStarSchema,
  updateComponentSchema,
  updateFieldSchema,
  updateProjectSchema,
  updateReleaseSchema,
} from "@/lib/projects/schemas";
import * as service from "@/lib/projects/service";
import { applyRolePreset, getScoped } from "@/lib/projects/service";
import { createProjectTemplate, deleteProjectTemplate, type ProjectTemplateView } from "@/lib/projects/templates";
import { togglePageStar } from "@/lib/wiki/stars";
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

export async function setProjectChatNameAction(input: unknown): Promise<ActionResult<{ name: string | null }>> {
  return runAction(async () => {
    const data = setProjectChatNameSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.setChatName(ctx, data.workspaceId, data.key, data.name);
    refreshWorkspacePages();
    return result;
  });
}

export async function setProjectIconAction(input: unknown): Promise<ActionResult<{ iconKey: string | null }>> {
  return runAction(async () => {
    const data = setProjectIconSchema.parse(input);
    const ctx = await requireCtx();
    const result = await setProjectIcon(ctx, data.workspaceId, data.key, data.preset);
    refreshWorkspacePages();
    return result;
  });
}

export async function requestIconUploadAction(
  input: unknown,
): Promise<ActionResult<{ storageKey: string; uploadUrl: string; contentType: string }>> {
  return runAction(async () => {
    const data = requestIconUploadSchema.parse(input);
    const ctx = await requireCtx();
    return requestIconUpload(ctx, data.workspaceId, data.key, data);
  });
}

export async function confirmIconUploadAction(input: unknown): Promise<ActionResult<{ iconKey: string }>> {
  return runAction(async () => {
    const data = confirmIconUploadSchema.parse(input);
    const ctx = await requireCtx();
    const result = await confirmIconUpload(ctx, data.workspaceId, data.key, data.storageKey);
    refreshWorkspacePages();
    return result;
  });
}

/** Turn the project's restricted-access switch on or off. */
export async function setProjectRestrictedAction(input: unknown): Promise<ActionResult<{ restricted: boolean }>> {
  return runAction(async () => {
    const data = setProjectRestrictedSchema.parse(input);
    const ctx = await requireCtx();
    const result = await setProjectRestricted(ctx, data.workspaceId, data.key, data.restricted);
    refreshWorkspacePages();
    return result;
  });
}

/** Apply a role preset to an existing project (E4). */
export async function applyRolePresetAction(input: unknown): Promise<ActionResult<{ preset: string; changedCount: number }>> {
  return runAction(async () => {
    const data = applyRolePresetSchema.parse(input);
    const ctx = await requireCtx();
    const result = await applyRolePreset(ctx, data.workspaceId, data.key, data.preset);
    refreshWorkspacePages();
    return result;
  });
}

/** Ask a restricted project's leads for access (E10). */
export async function requestProjectAccessAction(input: unknown): Promise<ActionResult<AccessRequestView>> {
  return runAction(async () => {
    const data = requestProjectAccessSchema.parse(input);
    const ctx = await requireCtx();
    const created = await requestProjectAccess(ctx, data.workspaceId, data.key, data.message ?? null);
    refreshWorkspacePages();
    return created;
  });
}

/** Approve or decline a pending access request (E10). */
export async function decideAccessRequestAction(input: unknown): Promise<ActionResult<AccessRequestView>> {
  return runAction(async () => {
    const data = decideAccessRequestSchema.parse(input);
    const ctx = await requireCtx();
    const decided = await decideAccessRequest(ctx, data.workspaceId, data.key, data.requestId, data.approve);
    refreshWorkspacePages();
    return decided;
  });
}

/** Save a project's structure as a reusable template (D5). */
export async function createProjectTemplateAction(input: unknown): Promise<ActionResult<ProjectTemplateView>> {
  return runAction(async () => {
    const data = createProjectTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const created = await createProjectTemplate(ctx, data.workspaceId, data.name, data.sourceProjectKey);
    refreshWorkspacePages();
    return created;
  });
}

/** Delete a project template (D5). */
export async function deleteProjectTemplateAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = deleteProjectTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const removed = await deleteProjectTemplate(ctx, data.workspaceId, data.templateId);
    refreshWorkspacePages();
    return removed;
  });
}

export async function updateProjectSettingsAction(input: unknown): Promise<ActionResult<service.ProjectRow>> {
  return runAction(async () => {
    const data = updateProjectSchema.parse(input);
    const ctx = await requireCtx();
    const project = await getScoped(ctx, data.workspaceId, data.key);
    assertCan(ctx, "project:update", { workspaceId: project.workspaceId, projectId: project.id });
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
    assertCan(ctx, "project:archive", { workspaceId: project.workspaceId, projectId: project.id });
    const archived = await service.archive(ctx, project.workspaceId, project.key);
    refreshWorkspacePages();
    return archived;
  });
}

export async function restoreProjectAction(input: unknown): Promise<ActionResult<service.ProjectRow>> {
  return runAction(async () => {
    const data = archiveProjectSchema.parse(input);
    const ctx = await requireCtx();
    const project = await service.getScopedIncludingArchived(ctx, data.workspaceId, data.key);
    assertCan(ctx, "project:restore", { workspaceId: project.workspaceId, projectId: project.id });
    const restored = await service.restore(ctx, project.workspaceId, project.key);
    refreshWorkspacePages();
    return restored;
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
    const label = await service.renameLabel(ctx, project.workspaceId, project.key, data.labelId, data.name, data.color);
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

export async function createFieldAction(input: unknown): Promise<ActionResult<ProjectFieldView>> {
  return runAction(async () => {
    const data = createFieldSchema.parse(input);
    const ctx = await requireCtx();
    const created = await createField(ctx, data.workspaceId, data.projectKey, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateFieldAction(input: unknown): Promise<ActionResult<ProjectFieldView>> {
  return runAction(async () => {
    const data = updateFieldSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await updateField(ctx, data.workspaceId, data.projectKey, data.fieldId, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function archiveFieldAction(input: unknown): Promise<ActionResult<ProjectFieldView>> {
  return runAction(async () => {
    const data = fieldTargetSchema.parse(input);
    const ctx = await requireCtx();
    const archived = await archiveField(ctx, data.workspaceId, data.projectKey, data.fieldId);
    refreshWorkspacePages();
    return archived;
  });
}

export async function restoreFieldAction(input: unknown): Promise<ActionResult<ProjectFieldView>> {
  return runAction(async () => {
    const data = fieldTargetSchema.parse(input);
    const ctx = await requireCtx();
    const restored = await restoreField(ctx, data.workspaceId, data.projectKey, data.fieldId);
    refreshWorkspacePages();
    return restored;
  });
}

export async function reorderFieldsAction(input: unknown): Promise<ActionResult<ProjectFieldView[]>> {
  return runAction(async () => {
    const data = reorderFieldsSchema.parse(input);
    const ctx = await requireCtx();
    const reordered = await reorderFields(ctx, data.workspaceId, data.projectKey, data.orderedIds);
    refreshWorkspacePages();
    return reordered;
  });
}

export async function createReleaseAction(input: unknown): Promise<ActionResult<ReleaseView>> {
  return runAction(async () => {
    const data = createReleaseSchema.parse(input);
    const ctx = await requireCtx();
    const created = await createRelease(ctx, data.workspaceId, data.projectKey, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateReleaseAction(input: unknown): Promise<ActionResult<ReleaseView>> {
  return runAction(async () => {
    const data = updateReleaseSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await updateRelease(ctx, data.workspaceId, data.projectKey, data.releaseId, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function createComponentAction(input: unknown): Promise<ActionResult<ComponentView>> {
  return runAction(async () => {
    const data = createComponentSchema.parse(input);
    const ctx = await requireCtx();
    const created = await createComponent(ctx, data.workspaceId, data.projectKey, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateComponentAction(input: unknown): Promise<ActionResult<ComponentView>> {
  return runAction(async () => {
    const data = updateComponentSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await updateComponent(ctx, data.workspaceId, data.projectKey, data.componentId, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function deleteComponentAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = componentTargetSchema.parse(input);
    const ctx = await requireCtx();
    const deleted = await deleteComponent(ctx, data.workspaceId, data.projectKey, data.componentId);
    refreshWorkspacePages();
    return deleted;
  });
}

export async function setProjectMemberAction(
  input: unknown,
): Promise<ActionResult<{ userId: string; role: "lead" | "member" | "viewer" | null }>> {
  return runAction(async () => {
    const data = setProjectMemberSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await setProjectMember(ctx, data.workspaceId, data.projectKey, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function bulkSetProjectMembersAction(input: unknown): Promise<ActionResult<BulkMemberResult[]>> {
  return runAction(async () => {
    const data = bulkProjectMembersSchema.parse(input);
    const ctx = await requireCtx();
    const results = await bulkSetProjectMembers(ctx, data.workspaceId, data.projectKey, data.entries);
    refreshWorkspacePages();
    return results;
  });
}

export async function copyProjectTeamAction(input: unknown): Promise<ActionResult<BulkMemberResult[]>> {
  return runAction(async () => {
    const data = copyProjectTeamSchema.parse(input);
    const ctx = await requireCtx();
    const results = await copyProjectTeam(ctx, data.workspaceId, data.projectKey, data.fromProjectKey);
    refreshWorkspacePages();
    return results;
  });
}

export async function toggleStarAction(input: unknown): Promise<ActionResult<{ starred: boolean }>> {
  return runAction(async () => {
    const data = toggleStarSchema.parse(input);
    const ctx = await requireCtx();
    if (data.targetType === "page") {
      // Page stars authorize against the page ACL, not the project one.
      const result = await togglePageStar(ctx, data.workspaceId, data.targetId);
      refreshWorkspacePages();
      return result;
    }
    assertCan(ctx, "project:view", { workspaceId: data.workspaceId });
    const result = await service.toggleStar(ctx, data.workspaceId, data.targetType, data.targetId);
    refreshWorkspacePages();
    return result;
  });
}
