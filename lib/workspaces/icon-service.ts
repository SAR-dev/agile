import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { workspaces } from "@/db/schema/workspaces";
import { NotFoundError } from "@/lib/errors";
import { confirmIconUpload, type IconTarget, readIconObject, requestIconUpload } from "@/lib/icons/upload";
import { logger } from "@/lib/logger";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import type { ProjectIconMime, ProjectIconPreset } from "@/lib/projects/icons";
import { deleteObject } from "@/lib/storage/s3";
import { now } from "@/lib/time";
import { getByIdScoped } from "./service";

/**
 * Workspace icons: per-workspace storage, row swap and permissions on top of
 * the shared upload pipeline in `lib/icons/upload.ts`. Only owners manage the
 * icon; any member may read it.
 */

const prefixFor = (workspaceId: string) => `workspace-icons/${workspaceId}/`;

async function manageableWorkspace(ctx: Ctx, workspaceId: string) {
  const workspace = await getByIdScoped(ctx, workspaceId);
  assertCan(ctx, "workspace:manage", { workspaceId });
  return workspace;
}

/** Points the workspace at a new icon, then removes the replaced upload (if any). */
async function swapIcon(workspaceId: string, iconKey: string | null): Promise<void> {
  const previous = await db.transaction(async (tx) => {
    const [row] = await tx.select({ iconKey: workspaces.iconKey }).from(workspaces).where(eq(workspaces.id, workspaceId)).for("update");
    if (!row) throw new NotFoundError("Workspace not found");
    await tx.update(workspaces).set({ iconKey, updatedAt: now() }).where(eq(workspaces.id, workspaceId));
    return row.iconKey;
  });
  if (previous?.startsWith("workspace-icons/") && previous !== iconKey) {
    await deleteObject(previous).catch((error: unknown) => logger.warn({ err: error }, "could not delete a workspace icon object"));
  }
}

function targetFor(workspace: { id: string; iconKey: string | null }): IconTarget {
  return {
    prefix: prefixFor(workspace.id),
    currentKey: async () => workspace.iconKey,
    swap: (iconKey) => swapIcon(workspace.id, iconKey),
    log: { workspaceId: workspace.id },
  };
}

/** Choose a preset, or pass null to fall back to initials. */
export async function setWorkspaceIcon(ctx: Ctx, workspaceId: string, preset: ProjectIconPreset | null) {
  const workspace = await manageableWorkspace(ctx, workspaceId);
  const iconKey = preset ? `preset:${preset}` : null;
  await swapIcon(workspace.id, iconKey);
  return { iconKey };
}

export async function requestWorkspaceIconUpload(ctx: Ctx, workspaceId: string, input: { mimeType: ProjectIconMime; sizeBytes: number }) {
  const workspace = await manageableWorkspace(ctx, workspaceId);
  return requestIconUpload(targetFor(workspace), input);
}

export async function confirmWorkspaceIconUpload(ctx: Ctx, workspaceId: string, storageKey: string) {
  const workspace = await manageableWorkspace(ctx, workspaceId);
  return confirmIconUpload(targetFor(workspace), storageKey);
}

/** The bytes of an uploaded workspace icon, for members of that workspace only. */
export async function readWorkspaceIcon(ctx: Ctx, workspaceId: string, ifNoneMatch: string | null = null) {
  // Membership is the access rule here too: a system admin without one gets not found.
  if (!ctx.memberships.has(workspaceId)) throw new NotFoundError("Not found");
  const [workspace] = await db.select({ iconKey: workspaces.iconKey }).from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
  const storageKey = workspace?.iconKey;
  if (!storageKey?.startsWith("workspace-icons/")) throw new NotFoundError("Not found");
  return readIconObject(storageKey, ifNoneMatch);
}
