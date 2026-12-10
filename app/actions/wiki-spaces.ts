"use server";

import type { ActionResult } from "@/lib/action-result";
import * as schemas from "@/lib/wiki/schemas";
import { archiveSpace, createSpace, listSpaces, removeSpaceMember, restoreSpace, setSpaceMember, updateSpace } from "@/lib/wiki/spaces";
import type { SpaceView } from "@/lib/wiki/types";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

/* ----------------------------------- spaces ---------------------------------- */

export async function listSpacesAction(input: unknown): Promise<ActionResult<SpaceView[]>> {
  return runAction(async () => {
    const data = schemas.scope.parse(input);
    const ctx = await requireCtx();
    return listSpaces(ctx, data.workspaceId);
  });
}

export async function createSpaceAction(input: unknown): Promise<ActionResult<SpaceView>> {
  return runAction(async () => {
    const data = schemas.createSpaceSchema.parse(input);
    const ctx = await requireCtx();
    const created = await createSpace(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateSpaceAction(input: unknown): Promise<ActionResult<SpaceView>> {
  return runAction(async () => {
    const data = schemas.updateSpaceSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await updateSpace(ctx, data.workspaceId, data.spaceKey, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function setSpaceMemberAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.setSpaceMemberSchema.parse(input);
    const ctx = await requireCtx();
    await setSpaceMember(ctx, data.workspaceId, data.spaceKey, data.userId, data.access);
    refreshWorkspacePages();
    return null;
  });
}

export async function removeSpaceMemberAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.removeSpaceMemberSchema.parse(input);
    const ctx = await requireCtx();
    await removeSpaceMember(ctx, data.workspaceId, data.spaceKey, data.userId);
    refreshWorkspacePages();
    return null;
  });
}

export async function archiveSpaceAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.archiveSpaceSchema.parse(input);
    const ctx = await requireCtx();
    await archiveSpace(ctx, data.workspaceId, data.spaceKey);
    refreshWorkspacePages();
    return null;
  });
}

export async function restoreSpaceAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.archiveSpaceSchema.parse(input);
    const ctx = await requireCtx();
    await restoreSpace(ctx, data.workspaceId, data.spaceKey);
    refreshWorkspacePages();
    return null;
  });
}
