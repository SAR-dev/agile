import { sql } from "drizzle-orm";
import { bigint, check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { comments } from "./comments";
import { attachmentStatus } from "./enums";
import { users } from "./identity";
import { meetings } from "./meetings";
import { tickets } from "./tickets";
import { pages } from "./wiki";
import { workspaces } from "./workspaces";

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    uploaderId: uuid("uploader_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    ticketId: uuid("ticket_id").references(() => tickets.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id").references(() => comments.id, { onDelete: "cascade" }),
    pageId: uuid("page_id").references(() => pages.id, { onDelete: "cascade" }),
    meetingId: uuid("meeting_id").references(() => meetings.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    /** Size as uploaded, before any server-side image processing; null for rows predating it. */
    originalSizeBytes: bigint("original_size_bytes", { mode: "number" }),
    /** Upload context (`lib/images/policy.ts`) chosen at request time; null for older rows. */
    uploadContext: text("upload_context"),
    storageKey: text("storage_key").notNull().unique(),
    status: attachmentStatus("status").notNull().default("pending"),
    /** Background video compression; null when none is running or failed (and for rows predating it). */
    processingStatus: text("processing_status", { enum: ["queued", "processing", "failed"] }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("attachments_ticket_idx").on(t.ticketId).where(sql`${t.deletedAt} is null`),
    index("attachments_comment_idx").on(t.commentId).where(sql`${t.deletedAt} is null`),
    index("attachments_page_idx").on(t.pageId).where(sql`${t.deletedAt} is null`),
    index("attachments_meeting_idx").on(t.meetingId).where(sql`${t.deletedAt} is null`),
    index("attachments_workspace_idx").on(t.workspaceId).where(sql`${t.deletedAt} is null`),
    index("attachments_pending_created_idx").on(t.createdAt).where(sql`${t.status} = 'pending'`),
    index("attachments_deleted_idx").on(t.deletedAt).where(sql`${t.deletedAt} is not null`),
    check("attachments_size_nonneg", sql`${t.sizeBytes} >= 0`),
    // 1 GiB: keep in step with ABSOLUTE_MAX_FILE_SIZE_BYTES (lib/images/context.ts).
    // Per-context limits below this are enforced by the upload service.
    check("attachments_size_cap_check", sql`${t.sizeBytes} <= 1073741824`),
    check(
      "attachments_processing_status_valid",
      sql`${t.processingStatus} is null or ${t.processingStatus} in ('queued', 'processing', 'failed')`,
    ),
    check(
      "attachments_upload_context_valid",
      sql`${t.uploadContext} is null or ${t.uploadContext} in ('ticket', 'comment', 'wiki', 'project_icon')`,
    ),
  ],
);
