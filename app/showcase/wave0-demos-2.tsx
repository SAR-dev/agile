"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { type ActionRow, ConditionBuilder, type ConditionRow } from "@/components/automations/condition-builder";
import { HealthBadge, StatusUpdatePost } from "@/components/board/health-badge";
import { WipIndicator } from "@/components/board/wip-indicator";
import { Checklist, type ChecklistItem, ChecklistProgressChip } from "@/components/issues/checklist";
import { DevelopmentPanel, DevLinkItem } from "@/components/issues/dev-link-panel";
import { DisplayOptions, type DisplayOptionsValue } from "@/components/issues/display-options";
import { EditableCell } from "@/components/issues/editable-cell";
import { QueryInput } from "@/components/issues/query-input";
import { ReviewRow } from "@/components/issues/review-row";
import { SavedViewMenu } from "@/components/issues/saved-view-menu";
import { type FieldMappingRow, FieldMappingTable } from "@/components/ui/field-mapping-table";
import { MonthCalendar, type MonthCalendarDay } from "@/components/ui/month-calendar";
import { SetDiff } from "@/components/ui/set-diff";
import { SetupChecklist, type SetupStep } from "@/components/ui/setup-checklist";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type Transition, TransitionMatrix } from "@/components/ui/transition-matrix";
import { VerificationBadge } from "@/components/wiki/verification-badge";
import { diffIssueSets, toISODate } from "@/lib/wave0";
import { Section } from "./section";

/** Wave 0 kit demos, part 2: views/review, checklist/mapping, transitions/conditions, diff/verification/dev, health/calendar/editable, WIP/query/setup. */
export default function Wave0Showcase2() {
  const t = useTranslations("wave0");
  const te = useTranslations("enums");
  const ti = useTranslations("issues");

  const [display, setDisplay] = React.useState<DisplayOptionsValue>({
    sort: "due",
    group: "none",
    columns: ["status", "assignee"],
    cardFields: ["due"],
  });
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
  const [query, setQuery] = React.useState("status:done assignee:Ana");
  const [setupSteps, setSetupSteps] = React.useState<SetupStep[]>([
    { id: "s1", label: t("showcase.stepProfile"), done: true },
    { id: "s2", label: t("showcase.stepProject"), done: true },
    { id: "s3", label: t("showcase.stepInvite"), done: false },
    { id: "s4", label: t("showcase.stepIssue"), done: false },
    { id: "s5", label: t("showcase.stepWiki"), done: false },
  ]);

  const now = new Date();
  const [calMonth, setCalMonth] = React.useState(() => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
  const day = (d: number) => toISODate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), d)));
  const calendarDays: MonthCalendarDay[] = [
    { date: day(3), entries: [{ id: "d1", label: t("samples.issueOne"), projectKey: "ENG", number: 42 }] },
    {
      date: day(10),
      entries: [
        { id: "d2", label: t("samples.issueOne"), projectKey: "ENG", number: 42 },
        { id: "d3", label: t("samples.issueTwo"), projectKey: "ENG", number: 43 },
        { id: "d4", label: t("samples.issueThree"), projectKey: "ENG", number: 44 },
        { id: "d5", label: t("samples.issueThree"), projectKey: "ENG", number: 45 },
      ],
    },
    { date: day(21), entries: [{ id: "d6", label: t("samples.issueThree"), projectKey: "ENG", number: 44 }] },
  ];

  const before = [
    { id: "1", title: t("samples.issueOne"), status: "todo" },
    { id: "2", title: t("samples.issueThree"), status: "todo" },
    { id: "3", title: t("samples.oldTitle"), status: "done" },
  ];
  const after = [
    { id: "1", title: t("samples.issueOne"), status: "in_progress" },
    { id: "2", title: t("samples.issueThree"), status: "todo" },
    { id: "4", title: t("samples.issueTwo"), status: "todo" },
  ];
  const diff = diffIssueSets(before, after);
  const toEntry = (issue: { id: string; title?: string }) => ({
    id: issue.id,
    title: issue.title ?? issue.id,
    projectKey: "ENG",
    number: Number(issue.id) + 40,
  });

  return (
    <>
      <Section title={t("showcase.savedDisplayReview")}>
        <div className="flex max-w-2xl flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <SavedViewMenu
              views={[
                { id: "v1", name: t("samples.viewBacklog"), isDefault: true },
                { id: "v2", name: t("samples.viewBoard") },
              ]}
              activeId="v1"
              onSaveCurrent={() => undefined}
              onRename={() => undefined}
              onSetDefault={() => undefined}
              onDelete={() => undefined}
              onSelect={() => undefined}
            />
            <DisplayOptions
              value={display}
              onChange={setDisplay}
              sortOptions={[
                { value: "due", label: te("issueStatus.todo") },
                { value: "title", label: t("samples.issueOne") },
              ]}
              groupOptions={[{ value: "status", label: t("display.sort") }]}
              columnOptions={[
                { value: "status", label: t("display.columns") },
                { value: "assignee", label: t("samples.issueThree") },
              ]}
              cardFieldOptions={[
                { value: "due", label: t("createFields.dueDate") },
                { value: "checklist", label: t("checklist.title") },
              ]}
            />
            <SavedViewMenu views={[]} disabled />
          </div>
          <ReviewRow
            issue={{
              projectKey: "ENG",
              number: 42,
              title: t("samples.issueOne"),
              type: "bug",
              priority: "high",
              sourceLabel: "GitHub",
              createdLabel: "2m",
            }}
            onAccept={() => undefined}
            onDecline={() => undefined}
            onDuplicate={() => undefined}
            onSnooze={() => undefined}
          />
          <ReviewRow
            issue={{ projectKey: "ENG", number: 43, title: t("samples.issueTwo"), type: "task" }}
            disabled
            onAccept={() => undefined}
            onDecline={() => undefined}
          />
        </div>
      </Section>

      <Section title={t("showcase.checklistMapping")}>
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

      <Section title={t("showcase.transitionCondition")}>
        <div className="grid grid-cols-1 max-w-2xl gap-4">
          <TransitionMatrix
            statuses={statuses}
            labelFor={(status) => te(`issueStatus.${status}`)}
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
              { value: "assignee", label: t("samples.issueThree") },
            ]}
            actionOptions={[
              { value: "notify", label: t("samples.recipeTwo") },
              { value: "assign", label: t("samples.recipeOne") },
            ]}
            valueOptions={{
              status: statuses.map((status) => ({ value: status, label: te(`issueStatus.${status}`) })),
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

      <Section title={t("showcase.diffVerificationDev")}>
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
                stateLabel: te("issueStatus.in_progress"),
                stateTone: "progress",
                time: "2h",
              },
              { id: "l3", kind: "commit", label: t("samples.commitLabel") },
              { id: "l4", kind: "deployment", label: t("samples.deployLabel"), stateLabel: te("issueStatus.done"), stateTone: "done" },
            ]}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <DevelopmentPanel links={[]} />
            <DevelopmentPanel loading />
            <DevelopmentPanel error={t("dev.error")} onRetry={() => undefined} />
          </div>
          <DevLinkItem
            link={{ id: "l5", kind: "mr", label: t("samples.longEventTitle"), stateLabel: te("issueStatus.todo"), time: "1d" }}
          />
        </div>
      </Section>

      <Section title={t("showcase.healthCalendarEditable")}>
        <div className="grid grid-cols-1 max-w-3xl gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <HealthBadge health="on-track" />
            <HealthBadge health="at-risk" />
            <HealthBadge health="off-track" />
          </div>
          <StatusUpdatePost health="at-risk" dateLabel="2026-12-08" author="Ana Novak" narrative={t("samples.statusUpdate")} />
          <MonthCalendar
            month={calMonth}
            days={calendarDays}
            onMonthChange={setCalMonth}
            onSelectDay={() => undefined}
            onSelectEntry={() => undefined}
          />
          <Table containerClassName="rounded-lg border border-border bg-card">
            <TableHeader>
              <TableRow>
                <TableHead>{t("samples.issueOne")}</TableHead>
                <TableHead>{t("createFields.status")}</TableHead>
                <TableHead>{t("createFields.dueDate")}</TableHead>
                <TableHead>{te("priority.high")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="max-w-56">
                  <EditableCell value={t("samples.issueOne")} onSave={() => undefined} />
                </TableCell>
                <TableCell>
                  <EditableCell
                    value={te("issueStatus.in_progress")}
                    editValue="in_progress"
                    kind="select"
                    options={statuses.map((status) => ({ value: status, label: te(`issueStatus.${status}`) }))}
                    onSave={() => undefined}
                  />
                </TableCell>
                <TableCell>
                  <EditableCell value="2026-12-20" kind="date" onSave={() => undefined} />
                </TableCell>
                <TableCell>
                  <EditableCell value="Ana Novak" kind="user" options={[{ value: "ana", label: "Ana Novak" }]} disabled />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </Section>

      <Section title={t("showcase.wipQuerySetup")}>
        <div className="grid grid-cols-1 max-w-xl gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <WipIndicator count={3} limit={5} />
            <WipIndicator count={7} limit={5} />
            <WipIndicator count={4} />
          </div>
          <QueryInput value={query} onChange={setQuery} suggestions={["status:done", "assignee:Ana", "project:ENG"]} />
          <QueryInput value="status:" onChange={() => undefined} error={t("samples.queryHint")} />
          <SetupChecklist
            steps={setupSteps}
            onStep={(id) => setSetupSteps((steps) => steps.map((step) => (step.id === id ? { ...step, done: true } : step)))}
          />
          <SetupChecklist steps={[]} disabled />
        </div>
      </Section>
    </>
  );
}
