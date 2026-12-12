"use client";

import * as React from "react";
import type { NotificationLiveState } from "@/components/notifications/notification-bell";

/**
 * Subscribes to the per-user SSE stream (B2). `onEvent` fires when a new
 * notification arrives for the signed-in user; callers refetch through the
 * authorized actions. EventSource reconnects automatically after drops, so
 * `connecting` simply means "not currently open".
 */
export function useNotificationStream(onEvent: () => void, enabled = true): NotificationLiveState {
  const [live, setLive] = React.useState<NotificationLiveState>("connecting");
  const callbackRef = React.useRef(onEvent);
  React.useEffect(() => {
    callbackRef.current = onEvent;
  }, [onEvent]);

  React.useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") {
      setLive("off");
      return;
    }
    const source = new EventSource("/api/notifications/stream");
    source.onopen = () => setLive("live");
    source.onerror = () => setLive(source.readyState === EventSource.CLOSED ? "off" : "connecting");
    const handler = () => callbackRef.current();
    source.addEventListener("notification", handler);
    return () => {
      source.removeEventListener("notification", handler);
      source.close();
    };
  }, [enabled]);

  return live;
}
