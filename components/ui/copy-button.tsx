"use client";

import { Check, Copy } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type CopyButtonProps = {
  value: string;
  label?: string;
  copiedLabel?: string;
  /** Icon-only button; `label` becomes the aria-label. */
  iconOnly?: boolean;
  variant?: React.ComponentProps<typeof Button>["variant"];
  className?: string;
};

/** Copies `value` to the clipboard and flips to a check for 2 seconds. Never logs the value. */
function CopyButton({ value, label = "Copy", copiedLabel = "Copied", iconOnly, variant = "secondary", className }: CopyButtonProps) {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<number | undefined>(undefined);

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy. Select the text and copy it manually.");
    }
  };

  const Icon = copied ? Check : Copy;
  return (
    <>
      <Button
        type="button"
        data-slot="copy-button"
        variant={variant}
        size={iconOnly ? "icon-sm" : "sm"}
        aria-label={iconOnly ? label : undefined}
        onClick={copy}
        className={className}
      >
        <Icon />
        {iconOnly ? null : copied ? copiedLabel : label}
      </Button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? copiedLabel : ""}
      </span>
    </>
  );
}

export type { CopyButtonProps };
export { CopyButton };
