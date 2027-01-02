// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { announceNotificationsChanged, NOTIFICATIONS_CHANGED } from "@/lib/notifications/client-events";

describe("announceNotificationsChanged", () => {
  it("dispatches the notifications:changed event on window", () => {
    const listener = vi.fn();
    window.addEventListener(NOTIFICATIONS_CHANGED, listener);
    try {
      announceNotificationsChanged();
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(NOTIFICATIONS_CHANGED, listener);
    }
  });
});
