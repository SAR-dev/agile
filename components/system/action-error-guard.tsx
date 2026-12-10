"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

/**
 * Server actions answer expected failures with an `ActionResult`, so callers only
 * handle `result.ok === false`. A transport failure — or an action that never made it
 * to the client — rejects instead, and without this the rejection is unhandled: the
 * button returns, nothing changes, and the user gets no explanation.
 *
 * This turns the first unhandled rejection into a visible message. It is a backstop,
 * not a substitute for handling `result.ok`.
 */
export function ActionErrorGuard() {
  const t = useTranslations("errors");
  React.useEffect(() => {
    let lastAt = 0;
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason: unknown = event.reason;
      const message = reason instanceof Error && reason.message ? reason.message : t("unexpected");
      // Several fields can fail in the same tick; one clear message beats a stack.
      const now = Date.now();
      if (now - lastAt < 1500) return;
      lastAt = now;
      toast.error(message);
    };
    window.addEventListener("unhandledrejection", onRejection);
    return () => window.removeEventListener("unhandledrejection", onRejection);
  }, [t]);
  return null;
}
