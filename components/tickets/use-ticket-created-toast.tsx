"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { workspaceSlugFromPath } from "./create-ticket-draft";

/**
 * The "ENG-42 created" toast with Open and Copy link. Shared by the create
 * dialog and the inline composer so both confirm a new ticket the same way.
 */
export function useTicketCreatedToast() {
  const t = useTranslations("tickets");
  const tc = useTranslations("common");
  const router = useRouter();

  return useCallback(
    (createdKey: string) => {
      const slug = workspaceSlugFromPath();
      const href = slug ? `${window.location.origin}/w/${slug}/tickets/${createdKey}` : null;
      toast.custom(
        (toastId) => (
          <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm shadow-sm">
            <span className="font-mono text-xs font-medium">{t("createdKey", { key: createdKey })}</span>
            <span className="ml-auto flex gap-1.5">
              {href ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    toast.dismiss(toastId);
                    router.push(`/w/${slug}/tickets/${createdKey}`);
                  }}
                >
                  {t("open")}
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(href ?? createdKey);
                    toast.success(t("linkCopied"));
                  } catch {
                    toast.error(tc("copyFailed"));
                  }
                }}
              >
                {t("copyLink")}
              </Button>
            </span>
          </div>
        ),
        { duration: 6000 },
      );
    },
    [router, t, tc],
  );
}
