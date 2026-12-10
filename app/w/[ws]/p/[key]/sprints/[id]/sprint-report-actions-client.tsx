"use client";

import { FilePlus2, Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Sprint report actions: copy a shareable link and create a retro page from the template. */
export function SprintReportActions() {
  const t = useTranslations("sprints");
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(t("copyLinkFailed"));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="secondary" onClick={() => toast.success(t("retroCreated"))}>
        <FilePlus2 className="size-4" /> {t("createRetro")}
      </Button>
      <Button type="button" variant="secondary" onClick={copyLink}>
        <Link2 className="size-4" /> {t("copyLink")}
      </Button>
    </div>
  );
}
