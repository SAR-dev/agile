"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

/** Toasts: short success/error feedback, with Undo where possible. Light only. */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="light"
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast: "!rounded-lg !border !border-border !bg-popover !text-sm !text-popover-foreground !shadow-md",
          actionButton: "!bg-primary !text-primary-foreground",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
