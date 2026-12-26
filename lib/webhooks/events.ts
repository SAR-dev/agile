/** Webhook event catalogue (client-safe: no server imports). */
export const WEBHOOK_EVENTS = [
  "ticket.created",
  "ticket.updated",
  "ticket.status_changed",
  "comment.added",
  "sprint.completed",
  "page.published",
  "meeting.created",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
