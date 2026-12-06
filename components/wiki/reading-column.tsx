import type * as React from "react";
import { cn } from "@/lib/utils";

type ReadingColumnProps = {
  children: React.ReactNode;
  className?: string;
};

/** Comfortable 760px measure for long-form wiki pages. */
export function ReadingColumn({ children, className }: ReadingColumnProps) {
  return (
    <div data-slot="reading-column" className={cn("mx-auto w-full max-w-[760px] px-4 py-6", className)}>
      {children}
    </div>
  );
}
