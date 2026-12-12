"use client";

import { Download, Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { buildSprintCsv, csvFilename, downloadCsv, type ExportSprintRow } from "@/lib/export/csv";

type SprintReportActionsProps = {
  projectKey: string;
  sprintName: string;
  rows: ExportSprintRow[];
};

/** Sprint report actions: copy a shareable link, or download the report scope as CSV (D10a). */
export function SprintReportActions({ projectKey, sprintName, rows }: SprintReportActionsProps) {
  const t = useTranslations("sprints");
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(t("copyLinkFailed"));
    }
  };

  const exportCsv = () => {
    downloadCsv(csvFilename([projectKey, sprintName, "report"]), buildSprintCsv(rows));
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="secondary" onClick={copyLink}>
        <Link2 className="size-4" /> {t("copyLink")}
      </Button>
      <Button type="button" variant="secondary" disabled={rows.length === 0} onClick={exportCsv}>
        <Download className="size-4" /> {t("exportCsv")}
      </Button>
    </div>
  );
}
