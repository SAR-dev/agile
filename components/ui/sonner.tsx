"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";
import { useResolvedTheme } from "@/lib/theme/use-resolved-theme";

/** Per-type colors. The `data-type` selector outranks the neutral base classes; plain toasts stay neutral. */
const TYPE_COLORS = [
  "data-[type=success]:!bg-status-done-bg data-[type=success]:!text-status-done-fg",
  "data-[type=error]:!bg-danger-subtle data-[type=error]:!text-danger-strong",
  "data-[type=warning]:!bg-highlight data-[type=warning]:!text-foreground",
  "data-[type=info]:!bg-status-progress-bg data-[type=info]:!text-status-progress-fg",
].join(" ");

/** Toasts: short success/error feedback, with Undo where possible. */
function Toaster(props: ToasterProps) {
  const theme = useResolvedTheme();
  return (
    <Sonner
      theme={theme}
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast: `!rounded-lg !border !border-border !bg-popover !text-sm !text-popover-foreground !shadow-md ${TYPE_COLORS}`,
          // Sonner gives descriptions their own gray; follow the toast's text color instead.
          description: "!text-current",
          actionButton: "!bg-primary !text-primary-foreground",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
