/** Serializable notification shape shared by the bell dropdown and the full list. */
export type NotificationView = {
  id: string;
  actor: { id: string; name: string };
  type: "assigned" | "mentioned" | "replied" | "commented" | "status_changed" | "page_commented";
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
    default:
      return "reply";
  }
}

/** Short phrase that completes "Ada …" in an inbox row or the bell dropdown. */
export function notificationSentence(type: NotificationView["type"]): string {
  switch (type) {
    case "assigned":
      return "assigned you an issue";
    case "mentioned":
      return "mentioned you";
    case "replied":
      return "replied to your comment";
    case "commented":
      return "commented on an issue you follow";
    case "status_changed":
      return "changed an issue status";
    case "page_commented":
      return "commented on a page";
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
