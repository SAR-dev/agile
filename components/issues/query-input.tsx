"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";
import { parseQueryTokens } from "@/lib/wave0";

type QueryInputProps = {
  value: string;
  onChange?: (value: string) => void;
  onSearch?: () => void;
  /** Suggestion snippets (e.g. "status:done") offered under the field; clicking appends one. */
  suggestions?: string[];
  error?: string | null;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
  className?: string;
};

/** Search field with token chips, key/value suggestions and an error hint (Wave 0). */
function QueryInput({
  value,
  onChange,
  onSearch,
  suggestions = [],
  error,
  disabled,
  placeholder,
  id = "query-input",
  className,
}: QueryInputProps) {
  const t = useTranslations("wave0.query");
  const tp = useTranslations("common");
  const tokens = React.useMemo(() => {
    const seen = new Map<string, number>();
    return parseQueryTokens(value).map((token) => {
      const occurrence = seen.get(token.raw) ?? 0;
      seen.set(token.raw, occurrence + 1);
      return { ...token, occurrence };
    });
  }, [value]);

  const append = (snippet: string) => {
    const next = value.trim() ? `${value.trim()} ${snippet}` : snippet;
    onChange?.(next);
  };

  return (
    <div data-slot="query-input" className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id} className="sr-only">
        {t("label")}
      </Label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" aria-hidden="true" />
        <Input
          id={id}
          value={value}
          placeholder={placeholder ?? tp("searchPlaceholder")}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="pr-16 pl-8"
          onChange={(event) => onChange?.(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onSearch?.();
            }
          }}
        />
        {value && !disabled ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("clear")}
            className="absolute top-0.5 right-8"
            onClick={() => onChange?.("")}
          >
            <X className="size-4" />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          className="absolute top-0.5 right-1 h-7"
          onClick={() => onSearch?.()}
          aria-label={tp("searchPlaceholder")}
        >
          <Search className="size-4" aria-hidden="true" />
        </Button>
      </div>

      {tokens.length > 0 ? (
        <ul className="flex flex-wrap items-center gap-1" aria-live="polite">
          {tokens.map((token) => (
            <li key={`${token.raw}-${token.occurrence}`} className="contents">
              <Lozenge className={token.key ? "bg-primary-subtle font-mono text-primary-strong" : "font-mono"}>{token.raw}</Lozenge>
            </li>
          ))}
        </ul>
      ) : null}

      {suggestions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1">
          <span className="flex h-6 items-center text-[11px] font-semibold text-muted-foreground">{t("suggestions")}</span>
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={disabled}
              onClick={() => append(suggestion)}
              className="inline-flex min-h-6 items-center rounded-md border border-border bg-card px-1.5 font-mono text-xs outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
            >
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export type { QueryInputProps };
export { QueryInput };
