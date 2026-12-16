/** Webhook event catalogue (client-safe: no server imports). */
export const WEBHOOK_EVENTS = [
  "issue.created",
  "issue.updated",
  "issue.status_changed",
  "comment.added",
  "sprint.completed",
  "page.published",
  "meeting.created",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
