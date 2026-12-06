"use client";

import { Download, Info } from "lucide-react";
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
  const download = () => {
    const header = `${appName ? `${appName} ` : ""}recovery codes\nEach code works once. Keep this file somewhere safe.\n\n`;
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
      <ul aria-label="Recovery codes" className="grid grid-cols-2 gap-x-6 gap-y-1.5">
        {codes.map((code) => (
          <li key={code} className="font-mono text-base tracking-wider">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton value={codes.join("\n")} label="Copy codes" copiedLabel="Copied" />
        <Button type="button" variant="secondary" size="sm" onClick={download}>
          <Download />
          Download
        </Button>
      </div>
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        Each code works once. They are shown only now, so save them somewhere safe before you continue.
      </p>
    </div>
  );
}

export { RecoveryCodes };
