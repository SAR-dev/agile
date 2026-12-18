"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { downloadCsv, toCsv } from "@/lib/export/csv";

/** CSV export from rows the page already loaded (permissions/filters applied server-side). */
function CsvButton({
  filename,
  headers,
  rows,
  disabled,
}: {
  filename: string;
  headers: string[];
  rows: (string | number)[][];
  disabled?: boolean;
}) {
  const t = useTranslations("reports");
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      disabled={disabled || rows.length === 0}
      onClick={() =>
        downloadCsv(
          filename,
          toCsv(
            headers,
            rows.map((row) => row.map((cell) => String(cell))),
          ),
        )
      }
    >
      <Download aria-hidden="true" />
      {t("exportCsv")}
    </Button>
  );
}

export { CsvButton };
