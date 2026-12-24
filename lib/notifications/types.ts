/** Serializable notification shape shared by the bell dropdown and the full list. */
export type NotificationView = {
  id: string;
  actor: { id: string; name: string; src?: string | null };
  type:
    | "assigned"
    | "mentioned"
    | "replied"
    | "commented"
    | "status_changed"
    | "page_commented"
    | "due_soon"
    | "page_published"
    | "page_updated"
    | "access_requested"
    | "access_decided"
    | "meeting_invited"
    | "meeting_rescheduled"
    | "meeting_reminder"
    | "role_changed"
    | "page_review_due"
    | "automation";
  ticketKey: string | null;
  ticketTitle: string | null;
  pageTitle: string | null;
  excerpt: string | null;
  createdAt: string;
  read: boolean;
  /** ISO instant the item is snoozed until, or null when it is in the inbox (B2). */
  snoozedUntil: string | null;
  archived: boolean;
  /** Inbox priority (B2): mentions and assignments sort first. */
  priority: "high" | "normal";
  targetHref: string;
  kind: "mention" | "assigned" | "reply" | "status" | "page" | "meeting";
};

export type NotificationTab = "all" | "unread" | "mentions" | "snoozed" | "archived" | "any";

/** Types that are never emailed, immediately or in a digest. */
export const IN_APP_ONLY_TYPES: ReadonlySet<string> = new Set<NotificationView["type"]>(["automation"]);

/** Mentions and assignments are the high-priority inbox group (B2). */
export function notificationPriority(type: NotificationView["type"]): NotificationView["priority"] {
  return type === "mentioned" || type === "assigned" || type === "meeting_invited" ? "high" : "normal";
}

/** Reads a string snapshot field without trusting the shape of jsonb payloads. */
export function payloadString(payload: Record<string, unknown> | null, key: string): string | null {
  if (!payload) return null;
  const value = payload[key];
  return typeof value === "string" ? value : null;
}

export function notificationKind(type: NotificationView["type"]): NotificationView["kind"] {
  switch (type) {
    case "mentioned":
      return "mention";
    case "assigned":
      return "assigned";
    case "status_changed":
    case "automation":
      return "status";
    case "page_commented":
    case "page_review_due":
    case "page_published":
    case "page_updated":
      return "page";
    case "meeting_invited":
    case "meeting_rescheduled":
    case "meeting_reminder":
      return "meeting";
    case "due_soon":
      return "assigned";
    case "role_changed":
    case "access_requested":
    case "access_decided":
      return "assigned";
    default:
      return "reply";
  }
}

/** Catalog key for the phrase that completes "Ada …"; translate it under `enums`. */
export function notificationVerbKey(type: NotificationView["type"]) {
  switch (type) {
    case "assigned":
      return "notificationVerb.assigned" as const;
    case "mentioned":
      return "notificationVerb.mentioned" as const;
    case "replied":
      return "notificationVerb.replied" as const;
    case "commented":
      return "notificationVerb.commented" as const;
    case "status_changed":
      return "notificationVerb.statusChanged" as const;
    case "page_commented":
      return "notificationVerb.pageCommented" as const;
    case "due_soon":
      return "notificationVerb.dueSoon" as const;
    case "role_changed":
      return "notificationVerb.roleChanged" as const;
    case "page_review_due":
      return "notificationVerb.pageReviewDue" as const;
    case "page_published":
      return "notificationVerb.pagePublished" as const;
    case "page_updated":
      return "notificationVerb.pageUpdated" as const;
    case "access_requested":
      return "notificationVerb.accessRequested" as const;
    case "access_decided":
      return "notificationVerb.accessDecided" as const;
    case "meeting_invited":
      return "notificationVerb.meetingInvited" as const;
    case "meeting_rescheduled":
      return "notificationVerb.meetingRescheduled" as const;
    case "meeting_reminder":
      return "notificationVerb.meetingReminder" as const;
    case "automation":
      return "notificationVerb.automation" as const;
  }
}

/** Ticket and wiki deep links use the same routes as the app shell. */
export function notificationHref(input: {
  workspaceSlug: string;
  ticketId: string | null;
  pageId: string | null;
  ticketKey: string | null;
  spaceKey: string | null;
  commentId: string | null;
  meetingId?: string | null;
}): string {
  const base = `/w/${input.workspaceSlug}`;
  const anchor = input.commentId ? `#comment-${input.commentId}` : "";
  if (input.meetingId) return `${base}/meetings/${input.meetingId}`;
  if (input.ticketId && input.ticketKey) return `${base}/tickets/${input.ticketKey}${anchor}`;
  if (input.pageId && input.spaceKey) return `${base}/wiki/${input.spaceKey}/${input.pageId}${anchor}`;
  return `${base}/notifications`;
}
