import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { issues as I } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { pageVersions as PV, pages as WP, spaces as WS } from "@/db/schema/wiki";
import { ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { deleteObject, presignGet } from "@/lib/storage/s3";
import { isInlineSafe } from "./filename";
import { findOwned } from "./shared";

const DOWNLOAD_TTL = 300;

export async function downloadUrl(ctx: Ctx, attachmentId: string): Promise<string> {
  const row = await findOwned(ctx, attachmentId);
  if (row.status !== "ready") throw new ValidationError("This file is not ready");
  assertCan(ctx, "attachment:download", { workspaceId: row.workspaceId });
  const inline = isInlineSafe(row.mimeType);
  return presignGet(row.storageKey, { filename: row.filename, inline, expiresInSeconds: DOWNLOAD_TTL });
}

/** Soft delete by the uploader or a workspace owner. */
export async function remove(ctx: Ctx, attachmentId: string): Promise<{ id: string }> {
  const row = await findOwned(ctx, attachmentId);
  assertCan(ctx, "attachment:delete", { workspaceId: row.workspaceId, ownerId: row.uploaderId });

  // An image can be embedded in an issue description or a wiki page; deleting the
  // bytes would leave a broken reference behind, so the text has to go first.
  const needle = `%${row.id}%`;
  const [issueRef] = await db
    .select({ id: I.id })
    .from(I)
    .innerJoin(P, eq(P.id, I.projectId))
    .where(and(eq(P.workspaceId, row.workspaceId), isNull(I.deletedAt), sql`${I.descriptionJson}::text LIKE ${needle}`))
    .limit(1);
  if (issueRef) throw new ValidationError("That file is used in an issue description. Remove it from the description first.");
  const [pageRef] = await db
    .select({ id: WP.id })
    .from(WP)
    .innerJoin(WS, eq(WS.id, WP.spaceId))
    .innerJoin(PV, eq(PV.id, WP.currentVersionId))
    .where(and(eq(WS.workspaceId, row.workspaceId), isNull(WP.deletedAt), sql`${PV.contentJson}::text LIKE ${needle}`))
    .limit(1);
  if (pageRef) throw new ValidationError("That file is used in a wiki page. Remove it from the page first.");

  await db.update(A).set({ deletedAt: new Date() }).where(eq(A.id, row.id));
  // Remove the object best-effort; the orphan job reconciles any stragglers.
  await deleteObject(row.storageKey).catch(() => undefined);
  return { id: row.id };
}
