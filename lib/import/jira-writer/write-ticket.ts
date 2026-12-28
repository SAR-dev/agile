import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/db/index";
import { attachments as attachmentTable } from "@/db/schema/attachments";
import { importRefs } from "@/db/schema/import";
import { labels, projects } from "@/db/schema/projects";
import { ticketEvents, ticketLabels, tickets, ticketWatchers } from "@/db/schema/tickets";
import { ticketTypes } from "@/db/schema/workspaces";
import { EXTENSION_MIME, SNIFFED_BLOCKED_EXTENSIONS } from "@/lib/attachments/limits";
import type { JiraSourceTicket } from "@/lib/import/jira-model";
import { rankBetween } from "@/lib/rank";
import { deleteObject, putObject } from "@/lib/storage/s3";
import { lockProjectHierarchy } from "@/lib/tickets/locks";
import { now } from "@/lib/time";
import { defaultStatus, ensureDefaultStatuses, resolveStatus } from "@/lib/workspaces/statuses";
import { defaultType, ensureDefaultTypes, resolveType } from "@/lib/workspaces/ticket-types";
import { PRIORITY, type richText, STATUS, TYPE } from "./mapping";
import { refFor } from "./refs";
import type { ImportContext, ImportOutcome, WarnFn } from "./types";

type Description = ReturnType<typeof richText> | null;

export async function writeTicket(
  context: ImportContext,
  outcome: ImportOutcome,
  source: JiraSourceTicket,
  projectId: string,
  reporterId: string,
  ticketReporterId: string,
  assigneeId: string | null,
  description: Description,
  warn: WarnFn,
): Promise<void> {
  await ensureDefaultStatuses(context.workspace.id);
  await ensureDefaultTypes(context.workspace.id);
  const statusRow =
    (await resolveStatus(context.workspace.id, STATUS[source.statusName.toLowerCase()] ?? "todo")) ??
    (await defaultStatus(context.workspace.id));
  let typeRow =
    (await resolveType(context.workspace.id, TYPE[source.typeName.toLowerCase()] ?? "task")) ??
    (await resolveType(context.workspace.id, "task")) ??
    (await defaultType(context.workspace.id));
  // Attachments first, outside the transaction (mirrors the Confluence
  // writer): objects upload before any DB write, and a rolled-back import
  // deletes them again instead of leaking invisible S3 objects with no row
  // for the orphan sweep to find.
  const ticketId = randomUUID();
  const uploaded: { id: string; filename: string; storageKey: string; mime: string; size: number }[] = [];
  for (const attachment of source.attachments ?? []) {
    try {
      const sniffed = await fileTypeFromBuffer(attachment.bytes);
      if (sniffed && SNIFFED_BLOCKED_EXTENSIONS.has(sniffed.ext)) {
        warn({ code: "attachment.blocked", message: `${attachment.filename} is an executable file`, item: source.key });
        continue;
      }
      const id = randomUUID();
      const storageKey = `${context.workspace.id}/${ticketId}/${id}-${attachment.filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120)}`;
      const mime = sniffed?.mime ?? EXTENSION_MIME[attachment.filename.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
      await putObject(storageKey, attachment.bytes, mime);
      uploaded.push({ id, filename: attachment.filename, storageKey, mime, size: attachment.bytes.length });
    } catch (error) {
      warn({ code: "attachment.failed", message: (error as Error).message.slice(0, 120), item: source.key });
    }
  }
  try {
    await db.transaction(async (tx) => {
      await lockProjectHierarchy(tx, projectId);
      const [project] = await tx
        .select({ nextTicketNumber: projects.nextTicketNumber })
        .from(projects)
        .where(eq(projects.id, projectId))
        .for("update");
      const [last] = await tx
        .select({ rank: tickets.rank })
        .from(tickets)
        .where(eq(tickets.projectId, projectId))
        .orderBy(desc(tickets.rank))
        .limit(1);
      const rank = rankBetween(last?.rank ?? null, null);
      const allocated = project?.nextTicketNumber ?? 1;
      await tx
        .update(projects)
        .set({ nextTicketNumber: allocated + 1 })
        .where(eq(projects.id, projectId));

      let parentId: string | null = null;
      if (typeRow.parentRule === "subtask") {
        parentId = source.parentKey ? await refFor(context.workspace.id, "jira", `ticket:${source.parentKey}`) : null;
        const [parent] = parentId ? await tx.select({ typeId: tickets.typeId }).from(tickets).where(eq(tickets.id, parentId)).limit(1) : [];
        const [parentType] = parent?.typeId
          ? await tx.select({ parentRule: ticketTypes.parentRule }).from(ticketTypes).where(eq(ticketTypes.id, parent.typeId)).limit(1)
          : [];
        if (!parent || parentType?.parentRule !== "epic_child") {
          warn({
            code: "parent.invalid",
            message: `Sub-task parent ${source.parentKey ?? "?"} is invalid; imported as a task`,
            item: source.key,
          });
          typeRow = (await resolveType(context.workspace.id, "task")) ?? (await defaultType(context.workspace.id));
          parentId = null;
        }
      }
      const [created] = await tx
        .insert(tickets)
        .values({
          id: ticketId,
          projectId,
          number: allocated,
          typeId: typeRow.id,
          parentId,
          title: source.summary.slice(0, 255),
          descriptionJson: description?.json as Record<string, unknown> | null,
          descriptionText: description?.text ?? null,
          statusId: statusRow.id,
          priority: PRIORITY[source.priorityName.toLowerCase()] ?? "medium",
          assigneeId,
          reporterId: ticketReporterId,
          estimate: source.storyPoints === null ? null : source.storyPoints.toFixed(1),
          rank,
          createdAt: source.created ? new Date(source.created) : now(),
          updatedAt: source.updated ? new Date(source.updated) : source.created ? new Date(source.created) : now(),
        })
        .returning({ id: tickets.id });
      if (!created) throw new Error("ticket insert returned no row");
      outcome.counts.tickets = (outcome.counts.tickets ?? 0) + 1;

      await tx.insert(ticketWatchers).values({ ticketId, userId: reporterId, reason: "reporter" }).onConflictDoNothing();
      if (assigneeId) {
        await tx.insert(ticketWatchers).values({ ticketId, userId: assigneeId, reason: "assignee" }).onConflictDoNothing();
      }
      await tx
        .insert(ticketEvents)
        .values({ ticketId, actorId: reporterId, type: "created", payload: { source: "jira", key: source.key } });
      const status = STATUS[source.statusName.toLowerCase()] ?? "todo";
      if (status !== "todo") {
        // Burndown reads status events, so keep the source timestamp.
        await tx.insert(ticketEvents).values({
          ticketId,
          actorId: reporterId,
          type: "status_changed",
          payload: { from: "todo", to: status, source: "jira" },
          createdAt: source.updated ? new Date(source.updated) : now(),
        });
      }

      for (const labelName of [...new Set(source.labels)]) {
        let [label] = await tx
          .select({ id: labels.id })
          .from(labels)
          .where(and(eq(labels.projectId, projectId), eq(labels.name, labelName)))
          .limit(1);
        if (!label) {
          [label] = await tx.insert(labels).values({ projectId, name: labelName, color: "#6B6157" }).returning({ id: labels.id });
          outcome.counts.labels = (outcome.counts.labels ?? 0) + 1;
        }
        if (label) await tx.insert(ticketLabels).values({ ticketId, labelId: label.id }).onConflictDoNothing();
      }

      for (const file of uploaded) {
        await tx.insert(attachmentTable).values({
          id: file.id,
          workspaceId: context.workspace.id,
          uploaderId: reporterId,
          ticketId,
          filename: file.filename,
          mimeType: file.mime,
          sizeBytes: file.size,
          storageKey: file.storageKey,
          status: "ready",
        });
        outcome.counts.attachments = (outcome.counts.attachments ?? 0) + 1;
      }

      await tx
        .insert(importRefs)
        .values({
          workspaceId: context.workspace.id,
          source: "jira",
          externalId: `ticket:${source.key}`,
          entityType: "ticket",
          entityId: ticketId,
        })
        .onConflictDoNothing();
    });
  } catch (error) {
    for (const file of uploaded) await deleteObject(file.storageKey).catch(() => undefined);
    throw error;
  }
}
