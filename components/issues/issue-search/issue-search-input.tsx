"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type IssueSearchInputProps = Omit<React.ComponentProps<typeof Input>, "className"> & {
  /** Accessible name and default placeholder. */
  label: string;
  loading?: boolean;
  /** Shows a clear button while there is text; the host empties its own state. */
  onClear?: () => void;
  className?: string;
  inputClassName?: string;
};

/**
 * The one issue-search field: search glyph, spinner, a clear button once there
 * is text, and the same height everywhere (the list toolbar can shrink it with
 * `inputClassName`).
 */
export function IssueSearchInput({ label, loading, onClear, className, inputClassName, ref, ...props }: IssueSearchInputProps) {
  const tc = useTranslations("issues");
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const hasText = typeof props.value === "string" && props.value.length > 0;
  const canClear = Boolean(onClear) && hasText && !props.disabled;
  const setRef = (node: HTMLInputElement | null) => {
    inputRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };
  return (
    <div className={cn("relative", className)}>
      <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        placeholder={props.placeholder ?? label}
        {...props}
        ref={setRef}
        className={cn("pl-8", canClear && "pr-14", loading && !canClear && "pr-8", inputClassName)}
      />
      {loading ? <Spinner className={cn("absolute top-1/2 -translate-y-1/2", canClear ? "right-8" : "right-2.5")} /> : null}
      {canClear ? (
        <button
          type="button"
          aria-label={tc("clear")}
          title={tc("clear")}
          className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none pointer-coarse:size-8"
          onClick={() => {
            onClear?.();
            inputRef.current?.focus();
          }}
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
