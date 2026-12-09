/**
 * Write stage for a Confluence HTML export.
 *
 * Pages are imported parents-first, each in its own transaction and recorded in
 * import_refs. Attachment bytes go to RustFS first (they cannot be part of the
 * transaction); if the transaction fails the uploaded objects are removed.
 */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { and, desc, eq, isNull } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { importRefs } from "@/db/schema/import";
import { issues as I } from "@/db/schema/issues";
import { projects as PR } from "@/db/schema/projects";
import { pages as P, pageIssueRefs as PIR, pageVersions as PV, spaces as SP } from "@/db/schema/wiki";
import { BLOCKED_EXTENSIONS, EXTENSION_MIME, MAX_ATTACHMENT_BYTES, SNIFFED_BLOCKED_EXTENSIONS } from "@/lib/attachments/limits";
import { htmlToTiptap } from "@/lib/import/convert/html-to-tiptap";
import type { HtmlExport } from "@/lib/import/sources/confluence-html";
import type { ImportWarning } from "@/lib/import/types";
import { rankBetween } from "@/lib/rank";
import { deleteObject, putObject } from "@/lib/storage/s3";
import { now } from "@/lib/time";
import { issueRefsFromJson, textFromJson } from "@/lib/wiki/content";
import type { ImportContext, ImportOutcome } from "./import-jira";

export type ConfluenceImportContext = ImportContext & { spaceKey: string };

function extensionOf(filename: string): string {
  return filename.includes(".") ? (filename.split(".").pop() ?? "").toLowerCase() : "";
}

function safeName(filename: string): string {
  return filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
}

async function refFor(workspaceId: string, externalId: string): Promise<string | null> {
  const [row] = await db
    .select({ entityId: importRefs.entityId })
    .from(importRefs)
    .where(and(eq(importRefs.workspaceId, workspaceId), eq(importRefs.source, "confluence"), eq(importRefs.externalId, externalId)))
    .limit(1);
  return row?.entityId ?? null;
}

/** `/attachments/<pageId>/<filename>` → filename (only for this page). */
function attachmentFilename(src: string, pageId: string): string | null {
  const match = /attachments\/([^/]+)\/(.+)$/.exec(src);
  if (!match || match[1] !== pageId) return null;
  try {
    return decodeURIComponent(match[2] ?? "");
  } catch {
    return match[2] ?? null;
  }
}

export async function importConfluenceHtml(context: ConfluenceImportContext, data: HtmlExport): Promise<ImportOutcome> {
  const outcome: ImportOutcome = {
    created: 0,
    skipped: 0,
    failed: 0,
    warnings: [...data.warnings],
    counts: { pages: 0, versions: 0, attachments: 0, issueRefs: 0 },
  };
  const warn = (warning: ImportWarning) => outcome.warnings.push(warning);
  const author = context.ctx.userId;

  // --- space -------------------------------------------------------------------
  const spaceExternalId = `space:${context.spaceKey}`;
  let spaceId = await refFor(context.workspace.id, spaceExternalId);
  if (!spaceId) {
    const [existing] = await db
      .select({ id: SP.id })
      .from(SP)
      .where(and(eq(SP.workspaceId, context.workspace.id), eq(SP.key, context.spaceKey)))
      .limit(1);
    spaceId = existing?.id ?? null;
    if (!spaceId) {
      const [created] = await db
        .insert(SP)
        .values({ workspaceId: context.workspace.id, key: context.spaceKey, name: data.spaceName, createdBy: author })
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
    outcome.failed += data.pages.length;
    warn({ code: "space.failed", message: `Could not resolve space ${context.spaceKey}` });
    return outcome;
  }

  // Index order is depth-first, so parents are always imported before children.
  for (const page of data.pages) {
    if (await refFor(context.workspace.id, `page:${page.id}`)) {
      outcome.skipped += 1;
      continue;
    }
    const parentId = page.parentId ? await refFor(context.workspace.id, `page:${page.parentId}`) : null;
    if (page.parentId && !parentId) {
      warn({ code: "page.orphan", message: `Parent ${page.parentId} was not imported; using the space root`, item: page.id });
    }

    const pageId = randomUUID();
    const uploaded: { id: string; filename: string; storageKey: string; size: number; mime: string }[] = [];
    try {
      // --- attachments (outside the transaction) ---------------------------------
      for (const file of page.attachments) {
        const bytes = await readFile(file.filePath);
        if (bytes.length > MAX_ATTACHMENT_BYTES) {
          warn({ code: "attachment.too-large", message: `${file.filename} is over 25 MB`, item: page.id });
          continue;
        }
        if (BLOCKED_EXTENSIONS.has(extensionOf(file.filename))) {
          warn({ code: "attachment.blocked", message: `${file.filename} is a blocked file type`, item: page.id });
          continue;
        }
        const sniffed = await fileTypeFromBuffer(bytes);
        if (sniffed && SNIFFED_BLOCKED_EXTENSIONS.has(sniffed.ext)) {
          warn({ code: "attachment.blocked", message: `${file.filename} is an executable file`, item: page.id });
          continue;
        }
        const id = randomUUID();
        const storageKey = `${context.workspace.id}/pages/${pageId}/${id}-${safeName(file.filename)}`;
        const mime = sniffed?.mime ?? EXTENSION_MIME[extensionOf(file.filename)] ?? "application/octet-stream";
        await putObject(storageKey, bytes, mime);
        uploaded.push({ id, filename: file.filename, storageKey, size: bytes.length, mime });
      }
      const byFilename = new Map(uploaded.map((file) => [file.filename, file]));

      const { json, warnings: convertWarnings } = htmlToTiptap(page.html, {
        imageSrc: (attrs) => {
          const filename = attachmentFilename(attrs.src ?? "", page.id);
          const found = filename ? byFilename.get(filename) : undefined;
          return found ? `/api/attachments/${found.id}/download` : null;
        },
      });
      for (const warning of convertWarnings) warn({ ...warning, item: page.id });

      // --- page, version, attachments, refs --------------------------------------
      await db.transaction(async (tx) => {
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
          createdBy: author,
        });
        const [version] = await tx
          .insert(PV)
          .values({
            pageId,
            versionNumber: 1,
            title: page.title,
            contentJson: json as Record<string, unknown>,
            authorId: author,
            message: "Imported from Confluence",
          })
          .returning({ id: PV.id });
        await tx
          .update(P)
          .set({ currentVersionId: version?.id ?? null, contentText: textFromJson(json) })
          .where(eq(P.id, pageId));

        for (const file of uploaded) {
          await tx.insert(A).values({
            id: file.id,
            workspaceId: context.workspace.id,
            uploaderId: author,
            pageId,
            filename: file.filename,
            mimeType: file.mime,
            sizeBytes: file.size,
            storageKey: file.storageKey,
            status: "ready",
          });
        }

        for (const ref of issueRefsFromJson(json)) {
          const [issue] = await tx
            .select({ id: I.id })
            .from(I)
            .innerJoin(PR, eq(PR.id, I.projectId))
            .where(and(eq(PR.workspaceId, context.workspace.id), eq(PR.key, ref.projectKey), eq(I.number, ref.number)))
            .limit(1);
          if (!issue) {
            warn({ code: "ref.issue-missing", message: `Issue ${ref.projectKey}-${ref.number} does not exist`, item: page.id });
            continue;
          }
          await tx.insert(PIR).values({ pageId, issueId: issue.id }).onConflictDoNothing();
          outcome.counts.issueRefs = (outcome.counts.issueRefs ?? 0) + 1;
        }

        await tx
          .insert(importRefs)
          .values({
            workspaceId: context.workspace.id,
            source: "confluence",
            externalId: `page:${page.id}`,
            entityType: "page",
            entityId: pageId,
          })
          .onConflictDoNothing();
      });

      outcome.created += 1;
      outcome.counts.pages = (outcome.counts.pages ?? 0) + 1;
      outcome.counts.versions = (outcome.counts.versions ?? 0) + 1;
      outcome.counts.attachments = (outcome.counts.attachments ?? 0) + uploaded.length;
    } catch (error) {
      outcome.failed += 1;
      warn({ code: "page.failed", message: (error as Error).message.slice(0, 200), item: page.id });
      for (const file of uploaded) await deleteObject(file.storageKey).catch(() => undefined);
    }
  }

  return outcome;
}
