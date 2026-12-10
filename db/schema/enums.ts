import { pgEnum } from "drizzle-orm/pg-core";

export const workspaceRole = pgEnum("workspace_role", ["owner", "member"]);
export const issueType = pgEnum("issue_type", ["epic", "story", "task", "bug", "subtask"]);
export const issueStatus = pgEnum("issue_status", ["todo", "in_progress", "done"]);
/** Bucket every custom status belongs to; completion/reporting key off this, never the key. */
export const statusCategory = pgEnum("status_category", ["todo", "doing", "done"]);
export const issuePriority = pgEnum("issue_priority", ["highest", "high", "medium", "low", "lowest"]);
export const linkType = pgEnum("link_type", ["blocks", "relates", "duplicates"]);
export const sprintState = pgEnum("sprint_state", ["planned", "active", "completed"]);
export const sprintOutcome = pgEnum("sprint_outcome", ["completed", "incomplete_to_backlog", "incomplete_to_sprint", "removed"]);
export const issueEventType = pgEnum("issue_event_type", [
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
]);
export const spaceAccess = pgEnum("space_access", ["none", "view", "edit", "admin"]);
export const mentionSource = pgEnum("mention_source", ["issue", "comment", "page", "page_comment"]);
export const notificationType = pgEnum("notification_type", [
  "assigned",
  "mentioned",
  "replied",
  "commented",
  "status_changed",
  "page_commented",
]);
export const starTarget = pgEnum("star_target", ["project", "space"]);
export const attachmentStatus = pgEnum("attachment_status", ["pending", "ready"]);
export const digestFrequency = pgEnum("digest_frequency", ["off", "daily"]);
export const systemRole = pgEnum("system_role", ["user", "admin"]);
