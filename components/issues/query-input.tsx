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
  /**
   * Suggestion snippets (e.g. "status:done") offered in a combobox listbox
   * under the field: ArrowUp/Down + Enter, or click/tap, appends one.
   */
  suggestions?: string[];
  error?: string | null;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
  className?: string;
};

/** Search field with token chips, a suggestion listbox (combobox pattern) and an error hint (Wave 0). */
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
  const [open, setOpen] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const optionRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const listboxId = `${id}-listbox`;
  const optionId = (index: number) => `${id}-option-${index}`;
  const hasSuggestions = suggestions.length > 0 && !disabled;

  const tokens = React.useMemo(() => {
    const seen = new Map<string, number>();
    return parseQueryTokens(value).map((token) => {
      const occurrence = seen.get(token.raw) ?? 0;
      seen.set(token.raw, occurrence + 1);
      return { ...token, occurrence };
    });
  }, [value]);

  React.useEffect(() => {
    if (open && activeIndex >= 0) optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  const append = (snippet: string) => {
    const next = value.trim() ? `${value.trim()} ${snippet}` : snippet;
    onChange?.(next);
    setActiveIndex(-1);
    setOpen(true);
  };

  const closeListbox = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (open && activeIndex >= 0 && suggestions[activeIndex]) append(suggestions[activeIndex]);
      else onSearch?.();
      return;
    }
    if (!hasSuggestions) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => (current + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => (current <= 0 ? suggestions.length - 1 : current - 1));
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      closeListbox();
    }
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
          role={hasSuggestions ? "combobox" : undefined}
          aria-autocomplete={hasSuggestions ? "list" : undefined}
          aria-expanded={hasSuggestions ? open : undefined}
          aria-controls={hasSuggestions ? listboxId : undefined}
          aria-activedescendant={hasSuggestions && open && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          className="pr-16 pl-8"
          onChange={(event) => onChange?.(event.target.value)}
          onFocus={() => hasSuggestions && setOpen(true)}
          onBlur={closeListbox}
          onKeyDown={onKeyDown}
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

      {hasSuggestions && open ? (
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-muted-foreground">{t("suggestions")}</span>
          <div
            id={listboxId}
            role="listbox"
            aria-label={t("suggestions")}
            className="flex max-h-48 flex-col gap-0.5 overflow-y-auto rounded-lg border border-border bg-card p-1"
          >
            {suggestions.map((suggestion, index) => {
              const active = index === activeIndex;
              return (
                <button
                  key={suggestion}
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  type="button"
                  id={optionId(index)}
                  role="option"
                  tabIndex={-1}
                  aria-selected={active}
                  className={cn(
                    "flex min-h-8 cursor-pointer items-center rounded-md px-2 text-left font-mono text-xs outline-none transition-colors",
                    active ? "bg-primary-subtle text-primary-strong" : "hover:bg-accent",
                  )}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => append(suggestion)}
                >
                  {suggestion}
                </button>
              );
            })}
          </div>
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
