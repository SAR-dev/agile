import type { LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type OptionCardProps = {
  title: string;
  description?: string;
  icon?: LucideIcon;
  selected?: boolean;
  onUse?: () => void;
  useLabel?: string;
  disabled?: boolean;
  className?: string;
};

/** One selectable preset/recipe card in an OptionCardGrid (Wave 0). */
function OptionCard({ title, description, icon: Icon, selected, onUse, useLabel, disabled, className }: OptionCardProps) {
  const t = useTranslations("sharedUi.optionCard");
  return (
    <div
      data-slot="option-card"
      aria-disabled={disabled || undefined}
      className={cn(
        "flex flex-col gap-2 rounded-lg border border-border bg-card p-3 transition-colors hover:border-border-strong",
        selected && "border-primary bg-primary-subtle/50",
        disabled && "opacity-50",
        className,
      )}
    >
      <div className="flex items-start gap-2">
        {Icon ? <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          {description ? <p className="mt-0.5 text-xs break-words text-muted-foreground">{description}</p> : null}
        </div>
      </div>
      {onUse ? (
        <div className="flex justify-end">
          <Button
            type="button"
            variant={selected ? "default" : "secondary"}
            size="sm"
            disabled={disabled}
            onClick={onUse}
            aria-pressed={selected}
          >
            {useLabel ?? t("use")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function OptionCardGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div data-slot="option-card-grid" className={cn("grid gap-2 sm:grid-cols-2", className)}>
      {children}
    </div>
  );
}

export type { OptionCardProps };
export { OptionCard, OptionCardGrid };
