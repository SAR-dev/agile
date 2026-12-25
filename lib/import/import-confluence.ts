/**
 * Write stage for Confluence imports (HTML export and REST).
 *
 * Sources normalise into `NormalizedPage`/`NormalizedVersion`; this writer
 * imports pages parents-first, each in its own transaction and recorded in
 * import_refs. Attachment bytes go to RustFS first (they cannot be part of the
 * transaction); if the transaction fails the uploaded objects are removed.
 */
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { users as U } from "@/db/schema/identity";
import { importRefs } from "@/db/schema/import";
import { projects as PR } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { pages as P, pageComments as PC, pageTicketRefs as PIR, pageVersions as PV, spaces as SP } from "@/db/schema/wiki";
import { BLOCKED_EXTENSIONS, EXTENSION_MIME, SNIFFED_BLOCKED_EXTENSIONS } from "@/lib/attachments/limits";
import { formatMegabytes } from "@/lib/attachments/shared";
import { resolveUploadLimits } from "@/lib/images/context";
import { getUploadLimits } from "@/lib/images/policy";
import { findImportRef } from "@/lib/import/refs";
import type { ImportWarning } from "@/lib/import/types";
import { rankBetween } from "@/lib/rank";
import { deleteObject, putObject } from "@/lib/storage/s3";
import { now } from "@/lib/time";
import { textFromJson, ticketRefsFromJson } from "@/lib/wiki/content";
import { syncPageBacklinks } from "@/lib/wiki/page-links";
import type { ImportContext, ImportOutcome } from "./import-jira";
import type { ImportAuthor, NormalizedPage, NormalizedSpace } from "./normalized";

function extensionOf(filename: string): string {
  return filename.includes(".") ? (filename.split(".").pop() ?? "").toLowerCase() : "";
}

function safeName(filename: string): string {
  return filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
}

async function refFor(workspaceId: string, externalId: string): Promise<string | null> {
  return (await findImportRef(workspaceId, "confluence", externalId))?.entityId ?? null;
}

/** Existing accounts win; unknown authors fall back to the importing operator. */
async function authorResolver(fallbackId: string) {
  const cache = new Map<string, string>();
  return async (author: ImportAuthor): Promise<string> => {
    const email = author.email?.trim().toLowerCase();
    if (!email) return fallbackId;
    const cached = cache.get(email);
    if (cached) return cached;
    const [user] = await db.select({ id: U.id }).from(U).where(eq(U.email, email)).limit(1);
    const id = user?.id ?? fallbackId;
    cache.set(email, id);
    return id;
  };
}

export async function importConfluence(
  context: ImportContext,
  space: NormalizedSpace,
  inputPages: NormalizedPage[],
): Promise<ImportOutcome> {
  const outcome: ImportOutcome = {
    created: 0,
    skipped: 0,
    failed: 0,
    warnings: [],
    counts: { pages: 0, versions: 0, comments: 0, attachments: 0, ticketRefs: 0 },
  };
  const warn = (warning: ImportWarning) => outcome.warnings.push(warning);
  const operator = context.ctx.userId;
  const resolveAuthor = await authorResolver(operator);

  // --- space -------------------------------------------------------------------
  const spaceExternalId = `space:${space.key}`;
  let spaceId = await refFor(context.workspace.id, spaceExternalId);
  if (!spaceId) {
    const [existing] = await db
      .select({ id: SP.id })
      .from(SP)
      .where(and(eq(SP.workspaceId, context.workspace.id), eq(SP.key, space.key)))
      .limit(1);
    spaceId = existing?.id ?? null;
    if (!spaceId) {
      const [created] = await db
        .insert(SP)
        .values({
          workspaceId: context.workspace.id,
          key: space.key,
          name: space.name,
          description: space.description ?? null,
          createdBy: operator,
        })
        .returning({ id: SP.id });
      spaceId = created?.id ?? null;
    }
    if (spaceId) {
      await db
        .insert(importRefs)
        .values({
          workspaceId: context.workspace.id,
          source: "confluence",
          externalId: spaceExternalId,
          entityType: "space",
          entityId: spaceId,
        })
        .onConflictDoNothing();
    }
  }
  if (!spaceId) {
    outcome.failed += inputPages.length;
    warn({ code: "space.failed", message: `Could not resolve space ${space.key}` });
    return outcome;
  }

  const wikiLimits = await getUploadLimits("wiki").catch(() => resolveUploadLimits("wiki", null));

  // Parents-first order is the caller's responsibility (index order / REST paging).
  for (const page of inputPages) {
    if (await refFor(context.workspace.id, `page:${page.externalId}`)) {
      outcome.skipped += 1;
      continue;
    }
    const parentId = page.parentExternalId ? await refFor(context.workspace.id, `page:${page.parentExternalId}`) : null;
    if (page.parentExternalId && !parentId) {
      warn({
        code: "page.orphan",
        message: `Parent ${page.parentExternalId} was not imported; using the space root`,
        item: page.externalId,
      });
    }

    const pageId = randomUUID();
    const uploaded: { id: string; filename: string; storageKey: string; size: number; mime: string }[] = [];
    try {
      // --- attachments (outside the transaction) ---------------------------------
      for (const file of page.attachments) {
        const bytes = file.bytes;
        if (bytes.length > wikiLimits.maxFileSizeBytes) {
          warn({
            code: "attachment.too-large",
            message: `${file.filename} exceeds the ${formatMegabytes(wikiLimits.maxFileSizeBytes)} MB wiki upload limit`,
            item: page.externalId,
          });
          continue;
        }
        if (BLOCKED_EXTENSIONS.has(extensionOf(file.filename))) {
          warn({ code: "attachment.blocked", message: `${file.filename} is a blocked file type`, item: page.externalId });
          continue;
        }
        const sniffed = await fileTypeFromBuffer(bytes);
        if (sniffed && SNIFFED_BLOCKED_EXTENSIONS.has(sniffed.ext)) {
          warn({ code: "attachment.blocked", message: `${file.filename} is an executable file`, item: page.externalId });
          continue;
        }
        const id = file.id ?? randomUUID();
        const storageKey = `${context.workspace.id}/pages/${pageId}/${id}-${safeName(file.filename)}`;
        const mime = sniffed?.mime ?? EXTENSION_MIME[extensionOf(file.filename)] ?? "application/octet-stream";
        await putObject(storageKey, bytes, mime);
        uploaded.push({ id, filename: file.filename, storageKey, size: bytes.length, mime });
      }

      // --- page, versions, comments, refs ----------------------------------------
      await db.transaction(async (tx) => {
        // The same per-space lock as creating or moving a page in the app.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${spaceId}))`);
        const [last] = await tx
          .select({ rank: P.rank })
          .from(P)
          .where(and(eq(P.spaceId, spaceId), parentId ? eq(P.parentId, parentId) : isNull(P.parentId)))
          .orderBy(desc(P.rank))
          .limit(1);
        await tx.insert(P).values({
          id: pageId,
          spaceId,
          parentId,
          title: page.title,
          rank: rankBetween(last?.rank ?? null, null),
          createdBy: operator,
          createdAt: page.versions[0]?.createdAt ?? now(),
        });

        let latest: { id: string; contentJson: Record<string, unknown>; createdAt: Date } | null = null;
        for (const version of [...page.versions].sort((a, b) => a.number - b.number)) {
          const authorId = await resolveAuthor(version.author);
          const [row] = await tx
            .insert(PV)
            .values({
              pageId,
              versionNumber: version.number,
              title: version.title,
              contentJson: version.contentJson,
              authorId,
              message: version.message,
              createdAt: version.createdAt,
            })
            .returning({ id: PV.id });
          if (row) latest = { id: row.id, contentJson: version.contentJson, createdAt: version.createdAt };
          outcome.counts.versions = (outcome.counts.versions ?? 0) + 1;
        }
        await tx
          .update(P)
          .set({
            title: latest ? (page.versions.at(-1)?.title ?? page.title) : page.title,
            currentVersionId: latest?.id ?? null,
            contentText: latest ? textFromJson(latest.contentJson) : null,
            updatedAt: latest?.createdAt ?? now(),
          })
          .where(eq(P.id, pageId));
        if (latest) await syncPageBacklinks(tx, context.workspace.id, pageId, latest.contentJson);

        for (const file of uploaded) {
          await tx.insert(A).values({
            id: file.id,
            workspaceId: context.workspace.id,
            uploaderId: operator,
            pageId,
            filename: file.filename,
            mimeType: file.mime,
            sizeBytes: file.size,
            storageKey: file.storageKey,
            status: "ready",
          });
        }

        // Comments: map source ids to new ids and flatten anything deeper than
        // one level (the reply-depth trigger only allows replies to a root).
        const byExternal = new Map(page.comments.map((comment) => [comment.externalId, comment]));
        const chain = (comment: { externalId: string; parentExternalId: string | null }): string[] => {
          const ids = [comment.externalId];
          let current = comment;
          while (current.parentExternalId && !ids.includes(current.parentExternalId)) {
            const parent = byExternal.get(current.parentExternalId);
            if (!parent) break;
            ids.push(parent.externalId);
            current = parent;
          }
          return ids;
        };
        const commentIds = new Map<string, string>();
        const orderedComments = [...page.comments].sort(
          (a, b) => chain(a).length - chain(b).length || a.createdAt.getTime() - b.createdAt.getTime(),
        );
        for (const comment of orderedComments) {
          const root = comment.parentExternalId ? chain(comment).at(-1) : null;
          const parentSource = root && root !== comment.externalId ? (commentIds.get(root) ?? null) : null;
          if (comment.parentExternalId && chain(comment).length > 2) {
            warn({ code: "comment.deep-reply", message: "Reply to a reply flattened to one level", item: comment.externalId });
          }
          const id = randomUUID();
          await tx.insert(PC).values({
            id,
            pageId,
            parentCommentId: parentSource,
            authorId: await resolveAuthor(comment.author),
            bodyJson: comment.bodyJson,
            bodyText: comment.bodyText,
            createdAt: comment.createdAt,
          });
          commentIds.set(comment.externalId, id);
          outcome.counts.comments = (outcome.counts.comments ?? 0) + 1;
        }

        for (const ref of latest ? ticketRefsFromJson(latest.contentJson) : []) {
          const [ticket] = await tx
            .select({ id: I.id })
            .from(I)
            .innerJoin(PR, eq(PR.id, I.projectId))
            .where(and(eq(PR.workspaceId, context.workspace.id), eq(PR.key, ref.projectKey), eq(I.number, ref.number)))
            .limit(1);
          if (!ticket) {
            warn({ code: "ref.ticket-missing", message: `Ticket ${ref.projectKey}-${ref.number} does not exist`, item: page.externalId });
            continue;
          }
          await tx.insert(PIR).values({ pageId, ticketId: ticket.id }).onConflictDoNothing();
          outcome.counts.ticketRefs = (outcome.counts.ticketRefs ?? 0) + 1;
        }

        await tx
          .insert(importRefs)
          .values({
            workspaceId: context.workspace.id,
            source: "confluence",
            externalId: `page:${page.externalId}`,
            entityType: "page",
            entityId: pageId,
          })
          .onConflictDoNothing();
      });

      outcome.created += 1;
      outcome.counts.pages = (outcome.counts.pages ?? 0) + 1;
      outcome.counts.attachments = (outcome.counts.attachments ?? 0) + uploaded.length;
    } catch (error) {
      outcome.failed += 1;
      warn({
        code: "page.failed",
        message: `${(error as Error).message} ${(error as { cause?: { message?: string } }).cause?.message ?? ""}`.slice(0, 400),
        item: page.externalId,
      });
      for (const file of uploaded) await deleteObject(file.storageKey).catch(() => undefined);
    }
  }

  return outcome;
}
