import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

type StepperStep = { id: string; label: string };

/**
 * Horizontal progress for short wizards (2FA setup). `current` is the zero-based index of the active step;
 * earlier steps show a check. Purely presentational: the wizard owns the state.
 */
function Stepper({
  steps,
  current,
  label,
  className,
}: {
  steps: readonly StepperStep[];
  current: number;
  label?: string;
  className?: string;
}) {
  const t = useTranslations("common");
  return (
    <ol data-slot="stepper" aria-label={label ?? t("progress")} className={cn("flex items-center gap-2", className)}>
      {steps.map((step, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li
            key={step.id}
            aria-current={active ? "step" : undefined}
            className={cn("flex items-center gap-2", i < steps.length - 1 && "flex-1")}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] leading-none font-semibold",
                done && "border-primary bg-primary text-primary-foreground",
                active && "border-primary bg-primary-subtle text-primary-strong",
                !done && !active && "border-border bg-secondary text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3" strokeWidth={3} /> : i + 1}
            </span>
            <span
              className={cn("text-xs whitespace-nowrap", active ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}
            >
              {step.label}
              <span className="sr-only">{done ? t("stepCompleted") : active ? t("stepCurrent") : ""}</span>
            </span>
            {i < steps.length - 1 ? (
              <span aria-hidden="true" className={cn("h-px min-w-3 flex-1", done ? "bg-primary" : "bg-border")} />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export type { StepperStep };
export { Stepper };
