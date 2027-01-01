"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type CopyButtonProps = {
  /** Resting icon; defaults to the copy glyph. */
  icon?: React.ComponentType;
  value: string;
  label?: string;
  copiedLabel?: string;
  /** Icon-only button; `label` becomes the aria-label. */
  iconOnly?: boolean;
  variant?: React.ComponentProps<typeof Button>["variant"];
  className?: string;
  disabled?: boolean;
};

/** Copies `value` to the clipboard and flips to a check for 2 seconds. Never logs the value. */
function CopyButton({ value, label, copiedLabel, iconOnly, variant = "secondary", className, disabled, icon }: CopyButtonProps) {
  const t = useTranslations("common");
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<number | undefined>(undefined);
  const buttonLabel = label ?? t("copy");
  const copiedText = copiedLabel ?? t("copied");

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  const Icon = copied ? Check : (icon ?? Copy);
  return (
    <>
      <Button
        type="button"
        data-slot="copy-button"
        variant={variant}
        size={iconOnly ? "icon-sm" : "sm"}
        aria-label={iconOnly ? buttonLabel : undefined}
        title={iconOnly ? buttonLabel : undefined}
        onClick={copy}
        disabled={disabled}
        className={className}
      >
        <Icon />
        {iconOnly ? null : copied ? copiedText : buttonLabel}
      </Button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? copiedText : ""}
      </span>
    </>
  );
}

export type { CopyButtonProps };
export { CopyButton };
