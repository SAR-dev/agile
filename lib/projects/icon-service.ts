import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { NotFoundError } from "@/lib/errors";
import {
  confirmIconUpload as confirmUpload,
  type IconTarget,
  readIconObject,
  requestIconUpload as requestUpload,
} from "@/lib/icons/upload";
import { logger } from "@/lib/logger";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { deleteObject } from "@/lib/storage/s3";
import { now } from "@/lib/time";
import type { ProjectIconMime, ProjectIconPreset } from "./icons";
import { getScoped } from "./service";

/**
 * Project icons: per-project storage, row swap and permissions on top of the
 * shared upload pipeline in `lib/icons/upload.ts`.
 */

const prefixFor = (workspaceId: string, projectId: string) => `icons/${workspaceId}/${projectId}/`;

async function editableProject(ctx: Ctx, workspaceId: string, key: string) {
  const project = await getScoped(ctx, workspaceId, key);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  return project;
}

/** Points the project at a new icon, then removes the replaced upload (if any). */
async function swapIcon(workspaceId: string, projectId: string, iconKey: string | null): Promise<void> {
  const previous = await db.transaction(async (tx) => {
    const scope = and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId));
    const [row] = await tx.select({ iconKey: projects.iconKey }).from(projects).where(scope).for("update");
    if (!row) throw new NotFoundError("Project not found");
    await tx.update(projects).set({ iconKey, updatedAt: now() }).where(scope);
    return row.iconKey;
  });
  if (previous?.startsWith("icons/") && previous !== iconKey) {
    await deleteObject(previous).catch((error: unknown) => logger.warn({ err: error }, "could not delete a project icon object"));
  }
}

function targetFor(workspaceId: string, project: { id: string; iconKey: string | null }): IconTarget {
  return {
    prefix: prefixFor(workspaceId, project.id),
    currentKey: async () => project.iconKey,
    swap: (iconKey) => swapIcon(workspaceId, project.id, iconKey),
    log: { projectId: project.id },
  };
}

/** Choose a preset, or pass null to remove the icon. */
export async function setProjectIcon(ctx: Ctx, workspaceId: string, key: string, preset: ProjectIconPreset | null) {
  const project = await editableProject(ctx, workspaceId, key);
  const iconKey = preset ? `preset:${preset}` : null;
  await swapIcon(workspaceId, project.id, iconKey);
  return { iconKey };
}

export async function requestIconUpload(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  input: { mimeType: ProjectIconMime; sizeBytes: number },
) {
  const project = await editableProject(ctx, workspaceId, key);
  return requestUpload(targetFor(workspaceId, project), input);
}

export async function confirmIconUpload(ctx: Ctx, workspaceId: string, key: string, storageKey: string) {
  const project = await editableProject(ctx, workspaceId, key);
  return confirmUpload(targetFor(workspaceId, project), storageKey);
}

/**
 * The bytes of an uploaded icon for a signed-in viewer. Not found when the
 * project is invisible to the caller or has no uploaded image.
 */
export async function readProjectIcon(ctx: Ctx, projectId: string, ifNoneMatch: string | null = null) {
  const [project] = await db
    .select({ workspaceId: projects.workspaceId, iconKey: projects.iconKey })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!project) throw new NotFoundError("Not found");
  assertCan(ctx, "project:view", { workspaceId: project.workspaceId, projectId });
  const storageKey = project.iconKey;
  if (!storageKey?.startsWith("icons/")) throw new NotFoundError("Not found");
  return readIconObject(storageKey, ifNoneMatch);
}
