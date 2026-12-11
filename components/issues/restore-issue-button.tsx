"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { restoreIssueAction } from "@/app/actions/issues";
import { Button } from "@/components/ui/button";

/** Trash row action (A12a): restore a soft-deleted issue and refresh the list. */
export function RestoreIssueButton({ workspaceId, issueKey }: { workspaceId: string; issueKey: string }) {
  const t = useTranslations("issues");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const result = await restoreIssueAction({ workspaceId, key: issueKey });
        setBusy(false);
        if (!result.ok) {
          toast.error(result.error.message);
          return;
        }
        router.refresh();
      }}
    >
      {t("restoreIssue")}
    </Button>
  );
}
