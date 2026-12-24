"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { type ActionRow, ConditionBuilder, type ConditionRow } from "@/components/automations/condition-builder";
import { Checklist, type ChecklistItem, ChecklistProgressChip } from "@/components/tickets/checklist";
import { DevelopmentPanel, DevLinkItem } from "@/components/tickets/dev-link-panel";
import { TicketChip } from "@/components/tickets/ticket-chip";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { type FieldMappingRow, FieldMappingTable } from "@/components/ui/field-mapping-table";
import { Label } from "@/components/ui/label";
import { MonthCalendar } from "@/components/ui/month-calendar";
import { SetDiff } from "@/components/ui/set-diff";
import type { SetupStep } from "@/components/ui/setup-checklist";
import { type Transition, TransitionMatrix } from "@/components/ui/transition-matrix";
import { VerificationBadge } from "@/components/wiki/verification-badge";
import { toISODate } from "@/lib/schedule";
import { diffTicketSets } from "@/lib/ticket-diff";
import { type CalendarSpanTicket, expandCalendarDays, filterCalendarDays } from "./calendar-model";
import { Section } from "./section";

type CalendarFilter = "all" | "todo" | "doing" | "done";

/** Month navigation (prev/today/next) plus status-category filter chips for the calendar demo. */
function CalendarToolbar({
  month,
  filter,
  onMonthChange,
  onFilterChange,
  labelFor,
}: {
  month: Date;
  filter: CalendarFilter;
  onMonthChange: (month: Date) => void;
  onFilterChange: (filter: CalendarFilter) => void;
  labelFor: (filter: CalendarFilter) => string;
}) {
  const tc = useTranslations("common");
  const t = useTranslations("sharedUi");
  const locale = useLocale();
  const shift = (delta: number) => onMonthChange(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + delta, 1)));
  const today = () => {
    const n = new Date();
    onMonthChange(new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1)));
  };
  return (
    <div className="flex flex-wrap items-center gap-2" data-slot="calendar-toolbar">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={tc("previousMonth")} onClick={() => shift(-1)}>
        <ChevronLeft className="size-4" />
      </Button>
      <span className="min-w-32 text-center text-sm font-semibold" aria-live="polite">
        {new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(month)}
      </span>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={tc("nextMonth")} onClick={() => shift(1)}>
        <ChevronRight className="size-4" />
      </Button>
      <Button type="button" variant="secondary" size="sm" onClick={today}>
        {t("calendar.today")}
      </Button>
      <span className="flex-1" />
      <fieldset className="m-0 flex flex-wrap gap-1 border-0 p-0">
        <legend className="sr-only">{t("showcase.calendarTitle")}</legend>
        {(["all", "todo", "doing", "done"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => onFilterChange(value)}
            className={
              filter === value
                ? "rounded-full bg-primary-subtle px-2.5 py-1 text-xs font-medium text-primary-strong outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                : "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
            }
          >
            {labelFor(value)}
          </button>
        ))}
      </fieldset>
    </div>
  );
}

/** Start-to-due span chip built on `TicketChip`: full chip on the start day, continuation bar after. */
function CalendarTicketChip({ ticket, spanLabel }: { ticket: CalendarSpanTicket; spanLabel?: string }) {
  return (
    <span className="inline-flex flex-col gap-0.5">
      <TicketChip
        projectKey={ticket.projectKey ?? "ENG"}
        number={ticket.number ?? 0}
        title={ticket.label}
        category={ticket.category}
        statusName={ticket.statusName}
      />
      <span className="pl-1 font-mono text-[11px] text-muted-foreground">
        {spanLabel ??
          (ticket.endDate && ticket.endDate !== ticket.startDate ? `${ticket.startDate} → ${ticket.endDate}` : ticket.startDate)}
      </span>
    </span>
  );
}

/** Workflow screens: checklist mapping, transitions and conditions, blocked transitions, workflow rules, calendar, diff/verification/dev. */
export default function WorkflowShowcase() {
  const t = useTranslations("sharedUi");
  const te = useTranslations("enums");
  const ti = useTranslations("tickets");
  const tc = useTranslations("common");
  const [blockedVariant, setBlockedVariant] = React.useState<"override" | "refused" | null>(null);
  const [workflowType, setWorkflowType] = React.useState("story");
  const [workflowTransitions, setWorkflowTransitions] = React.useState<Record<string, Transition[]>>({
    story: [
      { from: "todo", to: "in_progress" },
      { from: "in_progress", to: "done", requiredField: "assignee" },
    ],
    task: [{ from: "todo", to: "in_progress" }],
    bug: [{ from: "todo", to: "done" }],
  });
  const [requiredFields, setRequiredFields] = React.useState<ReadonlySet<string>>(new Set(["assignee"]));

  const [checklist, setChecklist] = React.useState<ChecklistItem[]>([
    { id: "c1", label: t("samples.checklistOne"), done: true },
    { id: "c2", label: t("samples.checklistTwo"), done: false },
    { id: "c3", label: t("samples.checklistThree"), done: false },
  ]);
  const [mappings, setMappings] = React.useState<FieldMappingRow[]>([
    { id: "f1", source: t("samples.mappingSource"), target: "assignee" },
    { id: "f2", source: t("samples.mappingSourceTwo"), required: true },
    { id: "f3", source: ti("summary"), target: "summary" },
  ]);
  const statuses = ["todo", "in_progress", "done"];
  const [transitions, setTransitions] = React.useState<Transition[]>([
    { from: "todo", to: "in_progress" },
    { from: "in_progress", to: "done", requiredField: "Estimate" },
  ]);
  const [conditions, setConditions] = React.useState<ConditionRow[]>([
    { id: "cond-1", field: "status", operator: "equals", value: "todo" },
  ]);
  const [actions, setActions] = React.useState<ActionRow[]>([{ id: "act-1", action: "notify", value: "Ana Novak" }]);
  const [dryResult, setDryResult] = React.useState<{ matched: number; total: number } | null>(null);
  const [_setupSteps, _setSetupSteps] = React.useState<SetupStep[]>([
    { id: "s1", label: t("showcase.stepProfile"), done: true },
    { id: "s2", label: t("showcase.stepProject"), done: true },
    { id: "s3", label: t("showcase.stepInvite"), done: false },
    { id: "s4", label: t("showcase.stepTicket"), done: false },
    { id: "s5", label: t("showcase.stepWiki"), done: false },
  ]);

  const [calMonth, setCalMonth] = React.useState(() => {
    const n = new Date();
    return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1));
  });
  const [calFilter, setCalFilter] = React.useState<CalendarFilter>("all");
  const calDay = React.useCallback(
    (d: number) => toISODate(new Date(Date.UTC(calMonth.getUTCFullYear(), calMonth.getUTCMonth(), d))),
    [calMonth],
  );
  const calTickets: CalendarSpanTicket[] = [
    {
      id: "ENG-42",
      label: t("samples.ticketOne"),
      projectKey: "ENG",
      number: 42,
      category: "doing",
      statusName: te("ticketStatus.in_progress"),
      startDate: calDay(3),
      endDate: calDay(6),
    },
    {
      id: "ENG-43",
      label: t("samples.ticketTwo"),
      projectKey: "ENG",
      number: 43,
      category: "todo",
      statusName: te("ticketStatus.todo"),
      startDate: calDay(10),
    },
    {
      id: "ENG-44",
      label: t("samples.ticketThree"),
      projectKey: "ENG",
      number: 44,
      category: "todo",
      statusName: te("ticketStatus.todo"),
      startDate: calDay(10),
      endDate: calDay(12),
    },
    {
      id: "ENG-45",
      label: t("samples.ticketThree"),
      projectKey: "ENG",
      number: 45,
      category: "doing",
      statusName: te("ticketStatus.in_progress"),
      startDate: calDay(10),
    },
    {
      id: "meeting:m1",
      label: t("calendarMeetingSample"),
      kind: "meeting",
      category: "doing",
      startDate: calDay(15),
    },
  ];
  const calDays = filterCalendarDays(
    expandCalendarDays(calTickets, {
      from: calDay(1),
      to: toISODate(new Date(Date.UTC(calMonth.getUTCFullYear(), calMonth.getUTCMonth() + 1, 0))),
    }),
    calFilter === "all" ? null : calFilter,
  );

  const before = [
    { id: "1", title: t("samples.ticketOne"), status: "todo" },
    { id: "2", title: t("samples.ticketThree"), status: "todo" },
    { id: "3", title: t("samples.oldTitle"), status: "done" },
  ];
  const after = [
    { id: "1", title: t("samples.ticketOne"), status: "in_progress" },
    { id: "2", title: t("samples.ticketThree"), status: "todo" },
    { id: "4", title: t("samples.ticketTwo"), status: "todo" },
  ];
  const diff = diffTicketSets(before, after);
  const toEntry = (ticket: { id: string; title?: string }) => ({
    id: ticket.id,
    title: ticket.title ?? ticket.id,
    projectKey: "ENG",
    number: Number(ticket.id) + 40,
  });

  return (
    <>
      <Section title={t("showcase.checklistMapping")} group="workflow">
        <div className="grid grid-cols-1 max-w-xl gap-4">
          <Checklist
            items={checklist}
            onToggle={(id, done) => setChecklist((items) => items.map((item) => (item.id === id ? { ...item, done } : item)))}
            onAdd={(label) => setChecklist((items) => [...items, { id: `c-${items.length + 1}`, label, done: false }])}
            onEdit={(id, label) => setChecklist((items) => items.map((item) => (item.id === id ? { ...item, label } : item)))}
            onRemove={(id) => setChecklist((items) => items.filter((item) => item.id !== id))}
            onMove={(id, direction) =>
              setChecklist((items) => {
                const index = items.findIndex((item) => item.id === id);
                const swap = direction === "up" ? index - 1 : index + 1;
                if (swap < 0 || swap >= items.length) return items;
                const next = [...items];
                const [moved] = next.splice(index, 1);
                if (moved) next.splice(swap, 0, moved);
                return next;
              })
            }
          />
          <Checklist items={[]} disabled />
          <div className="flex items-center gap-2">
            <ChecklistProgressChip done={2} total={5} />
            <ChecklistProgressChip done={5} total={5} />
          </div>
          <FieldMappingTable
            mappings={mappings}
            targetOptions={[
              { value: "assignee", label: ti("assignee") },
              { value: "priority", label: ti("priority") },
              { value: "summary", label: ti("summary") },
              { value: "labels", label: ti("labelsField") },
            ]}
            onChange={(id, target) => setMappings((rows) => rows.map((row) => (row.id === id ? { ...row, target } : row)))}
            dryRunSummary={t("samples.dryRunSummary")}
          />
          <FieldMappingTable mappings={[]} />
        </div>
      </Section>

      <Section title={t("showcase.transitionCondition")} nav={t("showcase.transitionConditionNav")} group="workflow">
        <div className="grid grid-cols-1 max-w-2xl gap-4">
          <TransitionMatrix
            statuses={statuses}
            labelFor={(status) => te(`ticketStatus.${status}`)}
            transitions={transitions}
            onToggle={(from, to, allowed) =>
              setTransitions((current) =>
                allowed ? [...current, { from, to }] : current.filter((tr) => !(tr.from === from && tr.to === to)),
              )
            }
          />
          <TransitionMatrix statuses={[]} />
          <ConditionBuilder
            conditions={conditions}
            actions={actions}
            fieldOptions={[
              { value: "status", label: t("createFields.status") },
              { value: "priority", label: te("priority.high") },
              { value: "assignee", label: t("samples.ticketThree") },
            ]}
            actionOptions={[
              { value: "notify", label: t("samples.recipeTwo") },
              { value: "assign", label: t("samples.recipeOne") },
            ]}
            valueOptions={{
              status: statuses.map((status) => ({ value: status, label: te(`ticketStatus.${status}`) })),
              priority: (["highest", "high", "medium", "low", "lowest"] as const).map((priority) => ({
                value: priority,
                label: te(`priority.${priority}`),
              })),
            }}
            onConditionsChange={setConditions}
            onActionsChange={setActions}
            onDryRun={() => setDryResult({ matched: 12, total: 40 })}
            dryRunResult={dryResult}
          />
        </div>
      </Section>

      <Section title={t("showcase.blockedTransitionTitle")} nav={t("showcase.blockedTransitionTitle")} group="workflow">
        <div className="flex max-w-2xl flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t("showcase.blockedTransitionBody")}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setBlockedVariant("override")}>
              {t("showcase.tryBlockedOverride")}
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => setBlockedVariant("refused")}>
              {t("showcase.tryBlockedRefused")}
            </Button>
          </div>
          <AlertDialog
            open={blockedVariant !== null}
            onOpenChange={(open) => {
              if (!open) setBlockedVariant(null);
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("showcase.blockedTransitionTitle")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {blockedVariant === "refused" ? t("showcase.blockedRefusedBody") : t("showcase.blockedTransitionBody")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="flex flex-col gap-2">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("showcase.blockedByHeading")}</p>
                <TicketChip
                  projectKey="ENG"
                  number={38}
                  title={t("samples.ticketOne")}
                  category="doing"
                  statusName={te("ticketStatus.in_progress")}
                />
                <TicketChip
                  projectKey="ENG"
                  number={44}
                  title={t("samples.ticketThree")}
                  category="todo"
                  statusName={te("ticketStatus.todo")}
                />
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel onClick={() => setBlockedVariant(null)}>
                  {blockedVariant === "refused" ? tc("close") : tc("cancel")}
                </AlertDialogCancel>
                {blockedVariant === "override" ? (
                  <AlertDialogAction
                    onClick={() => {
                      setBlockedVariant(null);
                      toast.success(t("showcase.transitionOverridden"));
                    }}
                  >
                    {t("showcase.overrideTransition")}
                  </AlertDialogAction>
                ) : null}
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </Section>

      <Section title={t("showcase.workflowRulesTitle")} nav={t("showcase.workflowRulesTitle")} group="workflow">
        <div className="grid grid-cols-1 max-w-2xl gap-4">
          <fieldset className="m-0 flex flex-wrap items-center gap-1 border-0 p-0">
            <legend className="sr-only">{t("showcase.workflowRulesTitle")}</legend>
            {(["story", "task", "bug"] as const).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={workflowType === type}
                onClick={() => setWorkflowType(type)}
                className={
                  workflowType === type
                    ? "rounded-md bg-primary-subtle px-2.5 py-1 text-xs font-medium text-primary-strong outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                    : "rounded-md px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
                }
              >
                {te(`ticketType.${type}`)}
              </button>
            ))}
          </fieldset>
          <TransitionMatrix
            statuses={statuses}
            labelFor={(status) => te(`ticketStatus.${status}`)}
            transitions={workflowTransitions[workflowType] ?? []}
            onToggle={(from, to, allowed) =>
              setWorkflowTransitions((current) => {
                const list = current[workflowType] ?? [];
                return {
                  ...current,
                  [workflowType]: allowed ? [...list, { from, to }] : list.filter((tr) => !(tr.from === from && tr.to === to)),
                };
              })
            }
          />
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("showcase.requiredFieldsLabel")}</p>
            <div className="flex flex-wrap gap-4">
              {[
                { value: "assignee", label: ti("assignee") },
                { value: "dueDate", label: ti("dueDate") },
                { value: "estimate", label: ti("estimate") },
              ].map((field) => (
                <span key={field.value} className="flex items-center gap-1.5">
                  <Checkbox
                    id={`wf-req-${field.value}`}
                    checked={requiredFields.has(field.value)}
                    onCheckedChange={(checked) =>
                      setRequiredFields((current) => {
                        const next = new Set(current);
                        if (checked === true) next.add(field.value);
                        else next.delete(field.value);
                        return next;
                      })
                    }
                  />
                  <Label htmlFor={`wf-req-${field.value}`} className="text-xs font-medium">
                    {field.label}
                  </Label>
                </span>
              ))}
            </div>
          </div>
          {requiredFields.size > 0 ? (
            <Alert variant="destructive">
              <AlertTitle>{t("showcase.transitionBlockedTitle")}</AlertTitle>
              <AlertDescription>
                {t("showcase.transitionBlockedBody", {
                  fields: [...requiredFields].map((value) => ti(value === "dueDate" ? "dueDate" : value)).join(", "),
                })}
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      </Section>

      <Section title={t("showcase.calendarTitle")} nav={t("showcase.calendarNav")} group="board">
        <div className="flex max-w-3xl flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t("showcase.calendarBody")}</p>
          <CalendarToolbar
            month={calMonth}
            filter={calFilter}
            onMonthChange={setCalMonth}
            onFilterChange={setCalFilter}
            labelFor={(value) =>
              value === "all"
                ? t("showcase.calendarFilterAll")
                : te(value === "doing" ? "ticketStatus.in_progress" : `ticketStatus.${value}`)
            }
          />
          <MonthCalendar
            month={calMonth}
            days={calDays}
            hideToolbar
            maxChipsPerDay={2}
            onMonthChange={setCalMonth}
            onSelectEntry={(id) => toast.success(t("showcase.calendarOpened", { id }))}
          />
          <div className="flex flex-wrap items-center gap-3">
            <CalendarTicketChip
              ticket={calTickets[0] as CalendarSpanTicket}
              spanLabel={t("showcase.calendarSpan", { start: calDay(3), end: calDay(6) })}
            />
            <CalendarTicketChip
              ticket={calTickets[1] as CalendarSpanTicket}
              spanLabel={t("showcase.calendarSingleDay", { date: calDay(10) })}
            />
          </div>
        </div>
      </Section>

      <Section title={t("showcase.diffVerificationDev")} nav={t("showcase.diffVerificationDevNav")} group="workflow">
        <div className="grid grid-cols-1 max-w-3xl gap-4">
          <SetDiff added={diff.added.map(toEntry)} removed={diff.removed.map(toEntry)} changed={diff.changed.map(toEntry)} />
          <SetDiff added={[]} removed={[]} changed={[]} />
          <div className="flex flex-wrap items-center gap-3">
            <VerificationBadge state="verified" owner="Ana Novak" dateLabel="2026-12-01" />
            <VerificationBadge state="review-due" owner="Rafi Sayed" dateLabel="2026-12-20" />
            <VerificationBadge state="stale" owner="Kenji Tanaka" />
            <VerificationBadge state="unverified" />
          </div>
          <DevelopmentPanel
            links={[
              { id: "l1", kind: "branch", label: t("samples.branchName") },
              {
                id: "l2",
                kind: "pr",
                label: t("samples.prTitle"),
                stateLabel: ti("devState.open"),
                stateTone: "progress",
                time: "2h",
              },
              { id: "l3", kind: "commit", label: t("samples.commitLabel") },
              { id: "l4", kind: "deployment", label: t("samples.deployLabel"), stateLabel: te("ticketStatus.done"), stateTone: "done" },
            ]}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <DevelopmentPanel links={[]} />
            <DevelopmentPanel loading />
            <DevelopmentPanel error={t("dev.error")} onRetry={() => undefined} />
          </div>
          <DevLinkItem link={{ id: "l5", kind: "mr", label: t("samples.longEventTitle"), stateLabel: ti("devState.draft"), time: "1d" }} />
        </div>
      </Section>
    </>
  );
}
