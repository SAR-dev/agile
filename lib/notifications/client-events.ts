/** Fired on `window` after the inbox page changes a notification, so the shell refreshes the bell and sidebar counts. */
export const NOTIFICATIONS_CHANGED = "notifications:changed";

export function announceNotificationsChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}
