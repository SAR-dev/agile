"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";

type AdminResult = { ok: boolean; error?: { message: string; fields?: Record<string, string> } };

/**
 * Runs an admin server action: shows the error toast or the success toast, then refreshes
 * the page data. `onSuccess` lets a caller close a dialog or clear a form.
 */
export function useAdminAction() {
  const router = useRouter();
  const terr = useTranslations("errors");
  const [pending, startTransition] = useTransition();

  function run(
    action: () => Promise<AdminResult>,
    success: string,
    onSuccess?: () => void,
    onError?: (error: { message: string; fields?: Record<string, string> }) => void,
  ) {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          const message = result.error?.message ?? terr("unexpected");
          onError?.({ message, fields: result.error?.fields });
          toast.error(message);
          return;
        }
        toast.success(success);
        onSuccess?.();
        router.refresh();
      } catch {
        toast.error(terr("unexpected"));
      }
    });
  }

  return { run, pending };
}
