import { pgEnum } from "drizzle-orm/pg-core";

export const workspaceRole = pgEnum("workspace_role", ["owner", "member"]);
export const issueType = pgEnum("issue_type", ["epic", "story", "task", "bug", "subtask"]);
export const issueStatus = pgEnum("issue_status", ["todo", "in_progress", "done"]);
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
export const aiFeature = pgEnum("ai_feature", [
  "smart_create",
  "writing_help",
  "summary",
  "field_suggestions",
  "duplicates",
  "breakdown",
  "nl_filter",
  "ask",
  "estimate_hint",
  "sprint_plan",
  "sprint_report",
  "meeting_actions",
  "page_helper",
]);
export const embeddingSource = pgEnum("embedding_source", ["issue", "page"]);
