"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Lozenge } from "@/components/ui/lozenge";
import type { AutomationActionOutcome } from "@/lib/automations/engine";
import type { AutomationRunView } from "@/lib/automations/runs";
import { formatDateTime } from "@/lib/format/date";
import { AUTOMATION_ACTION_LABELS, DISABLED_REASONS } from "./rule-constants";
import { useTriggerLabel } from "./trigger-label";

type Step = AutomationActionOutcome;

export function RunHistory({ slug, runs }: { slug: string; runs: AutomationRunView[] }) {
  const t = useTranslations("workspace");
  const triggerLabel = useTriggerLabel();
  const locale = useLocale();
  const runSteps = (run: AutomationRunView) => (run.detail.actions as Step[] | undefined) ?? [];
  const runOutcomeText = (run: AutomationRunView) => {
    const actions = runSteps(run).filter((step) => !step.info || step.ok !== true);
    const ok = actions.filter((action) => action.ok === true).length;
    return t("runActionsSummary", { ok, total: actions.length });
  };
  const actionName = (type: string) => {
    if (type === "rule") return t("runStepRule");
    const key = AUTOMATION_ACTION_LABELS.find(([value]) => value === type)?.[1];
    return key ? t(key) : type;
  };
  const stepText = (step: Step) => {
    if (step.info === "disabled") {
      const key = DISABLED_REASONS[step.reason as keyof typeof DISABLED_REASONS];
      return key ? t(key) : (step.error ?? t("runStatusFailed"));
    }
    // A rule-level entry counts the tickets a scheduled run selected.
    if (step.type === "rule" && step.info === "empty") return t("runTicketsEmpty");
    if (step.type === "rule" && step.info === "limit") return t("runTicketsLimit", { count: step.count ?? 0 });
    if (step.info === "then") return t("runStepThen");
    if (step.info === "else") return t("runStepElse");
    if (step.info === "skipped") return t("runStepSkipped");
    if (step.info === "each") return t("runStepEach", { count: step.count ?? 0 });
    if (step.info === "empty") return t("runStepEmpty");
    if (step.info === "limit") return t("runStepLimit", { count: step.count ?? 0 });
    return step.ok ? t("runStatusSucceeded") : (step.error ?? t("runStatusFailed"));
  };

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="mb-3 text-base font-semibold">{t("automationRunsTitle")}</h2>
      {runs.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("automationRunsEmpty")}</p>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border">
          {runs.map((run) => (
            <div key={run.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="text-sm font-medium">{run.ruleName}</span>
              <span className="text-xs text-muted-foreground">{triggerLabel(run.trigger)}</span>
              {run.ticketKey ? (
                <Link href={`/w/${slug}/tickets/${run.ticketKey}`} className="font-mono text-xs text-primary hover:underline">
                  {run.ticketKey}
                </Link>
              ) : null}
              <span className="text-xs text-muted-foreground">{runOutcomeText(run)}</span>
              <span className="ml-auto flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{formatDateTime(run.createdAt, locale)}</span>
                <Lozenge tone={run.status === "failed" ? "danger" : run.status === "partial" ? "progress" : "done"}>
                  {run.status === "failed"
                    ? t("runStatusFailed")
                    : run.status === "partial"
                      ? t("runStatusPartial")
                      : t("runStatusSucceeded")}
                </Lozenge>
              </span>
              {runSteps(run).length > 0 ? (
                <details className="w-full text-xs text-muted-foreground">
                  <summary className="cursor-pointer">{t("runSteps")}</summary>
                  <ol className="mt-1 grid gap-0.5">
                    {runSteps(run).map((step, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: a stored log, never reordered
                      <li key={index} className={step.ok ? "break-words" : "break-words text-destructive"}>
                        {step.ticketKey ? <span className="mr-1 font-mono">{step.ticketKey}</span> : null}
                        <span className="font-medium">{actionName(step.type)}</span>: {stepText(step)}
                      </li>
                    ))}
                  </ol>
                </details>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
