"use client";

import { ArrowRight, CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export type SetupStep = {
  id: string;
  label: string;
  done: boolean;
};

type SetupChecklistProps = {
  steps?: SetupStep[];
  title?: string;
  onStep?: (id: string) => void;
  disabled?: boolean;
  className?: string;
};

/** Onboarding steps with done state and links; builds on Checklist (Wave 0). */
function SetupChecklist({ steps = [], title, onStep, disabled, className }: SetupChecklistProps) {
  const t = useTranslations("sharedUi.setup");
  const done = steps.filter((step) => step.done).length;

  return (
    <div data-slot="setup-checklist" className={cn("flex flex-col gap-3 rounded-lg border border-border bg-card p-3", className)}>
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold">{title ?? t("title")}</span>
        <div className="flex-1" />
        <span className="text-xs text-muted-foreground">{t("progress", { done, total: steps.length })}</span>
      </div>
      <Progress value={done} max={Math.max(steps.length, 1)} aria-label={t("title")} />
      {steps.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {steps.map((step) => (
            <li key={step.id} className="flex h-8 items-center gap-2 text-sm">
              {step.done ? (
                <CircleCheck className="size-4 shrink-0 text-primary-strong" aria-hidden="true" />
              ) : (
                <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-border-strong" />
              )}
              <span className={cn("min-w-0 flex-1 truncate", step.done && "text-muted-foreground line-through")}>{step.label}</span>
              {!step.done && onStep ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled}
                  aria-label={step.label}
                  onClick={() => onStep(step.id)}
                >
                  <ArrowRight className="size-4" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export type { SetupChecklistProps };
export { SetupChecklist };
