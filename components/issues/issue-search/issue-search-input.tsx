"use client";

import { Search } from "lucide-react";
import type * as React from "react";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type IssueSearchInputProps = Omit<React.ComponentProps<typeof Input>, "className"> & {
  /** Accessible name and default placeholder. */
  label: string;
  loading?: boolean;
  className?: string;
  inputClassName?: string;
};

/**
 * The one issue-search field: search glyph, optional spinner and the same
 * height everywhere (the list toolbar can shrink it with `inputClassName`).
 */
export function IssueSearchInput({ label, loading, className, inputClassName, ...props }: IssueSearchInputProps) {
  return (
    <div className={cn("relative", className)}>
      <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input aria-label={label} placeholder={props.placeholder ?? label} {...props} className={cn("pl-8", inputClassName)} />
      {loading ? <Spinner className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2" /> : null}
    </div>
  );
}
