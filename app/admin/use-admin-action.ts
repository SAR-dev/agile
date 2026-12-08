"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

type AdminResult = { ok: boolean; error?: { message: string } };

/**
 * Runs an admin server action: shows the error toast or the success toast, then refreshes
 * the page data. `onSuccess` lets a caller close a dialog or clear a form.
 */
export function useAdminAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<AdminResult>, success: string, onSuccess?: () => void) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error?.message ?? "That didn't work. Try again.");
        return;
      }
      toast.success(success);
      onSuccess?.();
      router.refresh();
    });
  }

  return { run, pending };
}
