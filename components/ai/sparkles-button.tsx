"use client";

import { Loader2, Sparkles } from "lucide-react";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type SparklesButtonProps = Omit<React.ComponentProps<"button">, "children"> & {
  label: string;
  loading?: boolean;
};

/** Compact AI action: Sparkles icon + label, with a busy state that blocks clicks. */
function SparklesButton({ label, loading = false, disabled, className, ...props }: SparklesButtonProps) {
  return (
    <Button
      data-slot="sparkles-button"
      type="button"
      variant="subtle"
      className={cn("gap-1.5", className)}
      disabled={disabled || loading}
      {...props}
      aria-busy={loading}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
      {loading ? "Working…" : label}
    </Button>
  );
}

export type { SparklesButtonProps };
export { SparklesButton };
