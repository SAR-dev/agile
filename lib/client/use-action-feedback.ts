"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { type ActionError, type ActionResult, fail } from "@/lib/action-result";

/**
 * The shared feedback contract for one user action: while `run` is in
 * flight `pending` is true (wire it to disabled/aria-busy on every control
 * in the form) and re-entry is ignored, so double submits cannot fire.
 * Every failure is surfaced — server validation errors via toast plus
 * optional focusing of the first invalid field, thrown/network errors via
 * the generic translated message — and success is toast-confirmed when a
 * `success` message is given. Callers keep their input because `onSuccess`
 * (the only place that should clear/close) runs solely on `ok`. A re-entrant
 * call is refused with code `busy` and no toast: the control is already locked.
 */
export function useActionFeedback() {
  const t = useTranslations("errors");
  const [pending, setPending] = React.useState(false);
  const inFlight = React.useRef(false);

  const run = React.useCallback(
    async <T>(
      action: () => Promise<ActionResult<T>>,
      options?: {
        success?: string;
        onSuccess?: (data: T) => void;
        onError?: (error: ActionError) => void;
        /** Map of server field names to the DOM ids holding them, for focus + describedby wiring. */
        fieldIds?: Record<string, string>;
      },
    ): Promise<ActionResult<T>> => {
      const { success, onSuccess, onError, fieldIds } = options ?? {};
      if (inFlight.current) {
        return fail("busy", t("busy"));
      }
      inFlight.current = true;
      setPending(true);
      let focusId: string | null = null;
      try {
        const result = await action();
        if (!result.ok) {
          onError?.(result.error);
          if (result.error.fields && fieldIds) {
            for (const field of Object.keys(result.error.fields)) {
              const elementId = fieldIds[field];
              if (elementId && document.getElementById(elementId)) {
                focusId = elementId;
                break;
              }
            }
          }
          toast.error(result.error.message);
          return result;
        }
        // The action already succeeded. A throwing callback is a UI bug, not a
        // failed action: report it to the console, never as "something went wrong".
        try {
          onSuccess?.(result.data);
        } catch (callbackError) {
          console.error("useActionFeedback: onSuccess threw", callbackError);
        }
        if (success) toast.success(success);
        return result;
      } catch {
        const error: ActionError = { code: "unexpected", message: t("unexpected") };
        onError?.(error);
        toast.error(error.message);
        return fail(error.code, error.message);
      } finally {
        inFlight.current = false;
        setPending(false);
        // Focus after this render re-enables the field (a disabled input
        // cannot receive focus), hence the deferred call.
        if (focusId) {
          const elementId = focusId;
          setTimeout(() => document.getElementById(elementId)?.focus(), 0);
        }
      }
    },
    [t],
  );

  return { pending, run };
}

/**
 * Moves focus to the first field (in the server's field-error order) that
 * has a known element id. Returns the focused field name, if any, so
 * callers can also scroll it into view when needed.
 */
export function focusFirstInvalidField(fields: Record<string, string>, fieldIds: Record<string, string>): string | null {
  for (const field of Object.keys(fields)) {
    const elementId = fieldIds[field];
    if (!elementId) continue;
    const element = document.getElementById(elementId);
    if (element) {
      element.focus();
      return field;
    }
  }
  return null;
}
