/** Plain-language names for `admin_audit.action` values. Unknown actions fall back to the raw value. */
const ACTION_LABELS: Record<string, string> = {
  "user:deactivate": "Deactivated a user",
  "user:reactivate": "Reactivated a user",
  "user:sessions-revoke": "Revoked sessions",
  "user:totp-reset": "Reset two-factor",
  "user:setTitle": "Set a user's title",
  "user:clearTitle": "Cleared a user's title",
  "workspace:archive": "Archived a workspace",
  "workspace:create": "Created a workspace",
  "workspace:setup-resend": "Resent a setup email",
  "workspace:set-owner": "Made a user a workspace owner",
  "workspace:restore": "Restored a workspace",
  "workspace:quota": "Changed attachment quota",
  "workspace:view": "Opened a workspace",
  "automation:actor-change": "Changed who an automation runs as",
  "announcement:create": "Published an announcement",
  "announcement:activate": "Activated an announcement",
  "announcement:deactivate": "Deactivated an announcement",
  "admin:promote": "Promoted a system admin",
  "admin:remove-memberships": "Removed a system admin's memberships",
  "admin:demote": "Demoted a system admin",
  "admin:2fa-setup": "Set up two-factor",
  "settings:image-processing": "Changed image processing settings",
  "settings:virus-scan": "Changed virus scanning settings",
  "settings:reaction-emojis": "Changed reaction emojis",
  "feedback:set-status": "Changed a feedback status",
  "feedback:delete-post": "Deleted a feedback post",
  "feedback:delete-reply": "Deleted a feedback reply",
};

export function auditActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

/** The thing the action was done to: an email or slug from the audit detail, else the target type. */
export function auditTarget(targetType: string, detail: Record<string, unknown> | null): string {
  const email = detail?.email;
  if (typeof email === "string") return email;
  const slug = detail?.slug;
  if (typeof slug === "string") return slug;
  return targetType;
}
