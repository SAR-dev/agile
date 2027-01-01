"use client";

import * as React from "react";
import { setLeaveGuard } from "@/lib/navigation/leave-guard";

/** Dispatched when palette/shortcut navigation tries to leave a dirty settings form; the tab bar owns the dialog. */
export const UNSAVED_LEAVE_EVENT = "project-settings:unsaved-leave";

/**
 * While `dirty`, hold back in-app navigation: palette/shortcut navigation comes
 * through the leave guard (which asks the tab bar to confirm), tab links check
 * `useHasUnsavedWork`, and leaving the page entirely gets `beforeunload`.
 */
export function useUnsavedGuard(dirty: boolean) {
  React.useEffect(() => {
    if (!dirty) return;
    const release = setLeaveGuard((_href, proceed) => {
      window.dispatchEvent(new CustomEvent(UNSAVED_LEAVE_EVENT, { detail: { proceed } }));
      return true;
    });
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      release();
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [dirty]);
}
