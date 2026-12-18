"use client";

import * as React from "react";
import { toast } from "sonner";
import type { ActionError } from "@/lib/action-result";

/** Prompts before leaving the page while a section has unsaved edits. */
export function useBeforeUnload(dirty: boolean): void {
  React.useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older engines only prompt when returnValue is assigned.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

/** The meeting pages' shared failure toast: a conflict offers a reload, anything else its message. */
export function showActionError(error: ActionError, messages: { conflict: string; reload: string }): void {
  if (error.code === "conflict") {
    toast.error(messages.conflict, { action: { label: messages.reload, onClick: () => window.location.reload() } });
    return;
  }
  toast.error(error.message);
}
