/** Serializable notification shape shared by the bell dropdown and the full list. */
export type NotificationView = {
  id: string;
  actor: { id: string; name: string };
  type: "assigned" | "mentioned" | "replied" | "commented" | "status_changed" | "page_commented" | "due_soon" | "role_changed";
  issueKey: string | null;
  issueTitle: string | null;
  pageTitle: string | null;
  excerpt: string | null;
  createdAt: string;
  read: boolean;
  targetHref: string;
  kind: "mention" | "assigned" | "reply" | "status" | "page";
};

export type NotificationTab = "all" | "unread" | "mentions";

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
      return "status";
    case "page_commented":
      return "page";
    case "due_soon":
      return "assigned";
    case "role_changed":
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
  }
}

/** Issue and wiki deep links use the same routes as the app shell. */
export function notificationHref(input: {
  workspaceSlug: string;
  issueId: string | null;
  pageId: string | null;
  issueKey: string | null;
  spaceKey: string | null;
  commentId: string | null;
}): string {
  const base = `/w/${input.workspaceSlug}`;
  const anchor = input.commentId ? `#comment-${input.commentId}` : "";
  if (input.issueId && input.issueKey) return `${base}/issues/${input.issueKey}${anchor}`;
  if (input.pageId && input.spaceKey) return `${base}/wiki/${input.spaceKey}/${input.pageId}${anchor}`;
  return `${base}/notifications`;
}
