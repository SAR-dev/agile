"use client";

import { Download, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";

/**
 * Recovery codes, shown once. Copy puts one code per line on the clipboard; Download saves the same lines as a .txt file.
 * The caller formats the codes and must not keep them after this screen (the server stores only hashes).
 */
function RecoveryCodes({
  codes,
  appName,
  filename = "recovery-codes.txt",
  className,
}: {
  codes: readonly string[];
  appName?: string;
  filename?: string;
  className?: string;
}) {
  const t = useTranslations("account");
  const download = () => {
    const header = `${appName ? `${appName} ` : ""}${t("recoveryFileHeader")}\n\n`;
    const blob = new Blob([`${header}${codes.join("\n")}\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div data-slot="recovery-codes" className={cn("flex flex-col gap-3 rounded-lg border border-border bg-muted p-4", className)}>
      <ul aria-label={t("recoveryCodes")} className="grid grid-cols-2 gap-x-6 gap-y-1.5">
        {codes.map((code) => (
          <li key={code} className="font-mono text-base tracking-wider">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton value={codes.join("\n")} label={t("copyCodes")} copiedLabel={t("copied")} />
        <Button type="button" variant="secondary" size="sm" onClick={download}>
          <Download />
          {t("download")}
        </Button>
      </div>
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        {t("recoveryNote")}
      </p>
    </div>
  );
}

export { RecoveryCodes };
