import { pgEnum } from "drizzle-orm/pg-core";

/** Per-project roles (roadmap Phase 11); only meaningful on restricted projects (see can()). */
export const projectRole = pgEnum("project_role", ["lead", "member", "viewer"]);

export const workspaceRole = pgEnum("workspace_role", ["owner", "member"]);
/** Bucket every custom status belongs to; completion/reporting key off this, never the key. */
export const statusCategory = pgEnum("status_category", ["todo", "doing", "done"]);
/** How an ticket type may nest: `none` = no parent (epic-like), `epic_child` = may sit under a `none`, `subtask` = must sit under an `epic_child`, `any` = free-form parent. */
export const parentRule = pgEnum("parent_rule", ["none", "epic_child", "subtask", "any"]);
/** Custom field kinds (roadmap Phase 2). */
export const fieldKind = pgEnum("field_kind", ["text", "number", "select", "user", "date", "checkbox"]);
export const ticketPriority = pgEnum("ticket_priority", ["highest", "high", "medium", "low", "lowest"]);
export const linkType = pgEnum("link_type", ["blocks", "relates", "duplicates"]);
export const sprintState = pgEnum("sprint_state", ["planned", "active", "completed"]);
/** Release lifecycle (roadmap Phase 3): planned → active → released, archived from anywhere. */
export const releaseState = pgEnum("release_state", ["planned", "active", "released", "archived"]);
/** What `/p/KEY` opens: the new Overview (default) or the Board for board-first users (D2). */
export const projectLanding = pgEnum("project_landing", ["overview", "board"]);

/** What a Day plan plan item points at; no foreign key on the source, as with todo sources. */
export const workPlanSource = pgEnum("work_plan_source", ["ticket", "page", "comment", "page_comment", "meeting", "text"]);
/** Plan item state; a running session is what "doing" means, so there is no doing value. */
export const workPlanStatus = pgEnum("work_plan_status", ["planned", "done", "dropped"]);
export const sprintOutcome = pgEnum("sprint_outcome", ["completed", "incomplete_to_backlog", "incomplete_to_sprint", "removed"]);
export const ticketEventType = pgEnum("ticket_event_type", [
  "created",
  "field_changed",
  "status_changed",
  "assigned",
  "sprint_changed",
  "parent_changed",
  "label_added",
  "label_removed",
  "link_added",
  "link_removed",
  "comment_added",
  "attachment_added",
  "worklog_added",
  "worklog_removed",
  "checklist_changed",
  "dev_link_added",
  "dev_link_updated",
  "dev_link_removed",
  "comment_resolved",
  "comment_reopened",
  "comment_pinned",
  "comment_unpinned",
]);
export const spaceAccess = pgEnum("space_access", ["none", "view", "edit", "admin"]);
export const mentionSource = pgEnum("mention_source", ["ticket", "comment", "page", "page_comment"]);
export const notificationType = pgEnum("notification_type", [
  "assigned",
  "mentioned",
  "replied",
  "commented",
  "status_changed",
  "page_commented",
  "due_soon",
  "role_changed",
  "page_review_due",
  "page_published",
  "page_updated",
  "access_requested",
  "access_decided",
  "meeting_invited",
  "meeting_rescheduled",
  "meeting_reminder",
  "automation",
]);
export const accessRequestStatus = pgEnum("access_request_status", ["pending", "approved", "declined"]);
export const starTarget = pgEnum("star_target", ["project", "space", "page"]);
/** Why a user watches an ticket (F5): the first subscription reason wins. */
export const watchReason = pgEnum("watch_reason", ["reporter", "assignee", "mentioned", "commenter", "manual"]);
export const attachmentStatus = pgEnum("attachment_status", ["pending", "ready"]);
export const digestFrequency = pgEnum("digest_frequency", ["off", "daily"]);
export const themePreference = pgEnum("theme_preference", ["light", "dark", "system"]);
export const systemRole = pgEnum("system_role", ["user", "admin"]);
/** What a to-do was made from. */
export const todoSourceType = pgEnum("todo_source_type", ["ticket", "page", "comment", "page_comment"]);
export const feedbackKind = pgEnum("feedback_kind", ["bug", "feature"]);
export const feedbackStatus = pgEnum("feedback_status", ["open", "planned", "done", "declined"]);
