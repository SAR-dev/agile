"use client";

import { DndContext } from "@dnd-kit/core";
import { useTranslations } from "next-intl";
import * as React from "react";
import { BoardColumn } from "@/components/board/board-column";
import { EpicRow } from "@/components/board/epic-row";
import { ScopeChangeList } from "@/components/board/scope-change-list";
import { StartSprintDialog } from "@/components/board/start-sprint-dialog";
import { BulkActionBar } from "@/components/issues/bulk-action-bar";
import { CreateIssueExtraFields } from "@/components/issues/create-issue-fields";
import { IssueCard } from "@/components/issues/issue-card";
import { WatchButton } from "@/components/issues/watch-button";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { NotificationItem } from "@/components/notifications/notification-item";
import { AgingList } from "@/components/reports/aging-list";
import { CreatedResolvedChart } from "@/components/reports/created-resolved-chart";
import { CycleTimeScatter } from "@/components/reports/cycle-time-scatter";
import { EstimateVarianceTable } from "@/components/reports/estimate-variance-table";
import { ReportFilterBar } from "@/components/reports/report-filter-bar";
import { SprintCommitmentTable } from "@/components/reports/sprint-commitment-table";
import { ThroughputChart } from "@/components/reports/throughput-chart";
import { LongestWaitsList, TimeInStatusChart } from "@/components/reports/time-in-status-chart";
import { WorkloadTable } from "@/components/reports/workload-table";
import { MembersTable } from "@/components/settings/members-table";
import { NoAccessPage } from "@/components/system/no-access-page";
import { Button } from "@/components/ui/button";
import { Outline } from "@/components/wiki/outline";
import { TemplatePicker } from "@/components/wiki/template-picker";
import { Section } from "./section";

/** Shared UI demos for the in-place extensions to existing components. */
export default function SharedUiExtensionsShowcase() {
  const t = useTranslations("sharedUi");
  const te = useTranslations("enums");
  const [watchingPage, setWatchingPage] = React.useState(true);
  const [templateId, setTemplateId] = React.useState("t2");
  const [extraStatus, setExtraStatus] = React.useState("todo");
  const [extraDue, setExtraDue] = React.useState("2026-12-20");
  const [extraWatchers, setExtraWatchers] = React.useState<string[]>(["ana"]);

  return (
    <Section title={t("showcase.extensions")} nav={t("showcase.extensionsNav")} group="misc">
      <div className="grid grid-cols-1 max-w-3xl gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <WatchButton
            target="page"
            watching={watchingPage}
            count={3}
            expiryLabel={t("watcher.expires", { date: "Fri" })}
            onToggle={setWatchingPage}
          />
          <WatchButton target="space" watching={false} count={0} onToggle={() => undefined} />
          <WatchButton watching count={5} onToggle={() => undefined} />
        </div>

        <TemplatePicker
          templates={[
            { id: "t1", title: t("samples.pageTitle"), description: t("samples.statusUpdate"), kind: "wiki", icon: "page" },
            { id: "t2", title: t("samples.issueOne"), description: t("samples.recipeOneDesc"), kind: "issue", icon: "decision" },
            { id: "t3", title: t("samples.spaceName"), description: t("samples.recipeTwoDesc"), kind: "wiki", icon: "meeting" },
          ]}
          selectedId={templateId}
          onSelect={setTemplateId}
          onSaveAsTemplate={() => undefined}
        />

        <MembersTable
          members={[
            { id: "u-ana", name: "Ana Novak", email: "ana@acme.dev", role: "owner", isPrimaryLead: true },
            { id: "u-rafi", name: t("samples.leadReviewName"), email: "rafi@acme.dev", role: "member", isLead: true },
            { id: "u-kenji", name: "Kenji Tanaka", email: "kenji@acme.dev", role: "member" },
          ]}
          leadRolesToReview={[{ id: "u-rafi", name: t("samples.leadReviewName") }]}
          onBulkAdd={() => undefined}
          onRoleChange={() => undefined}
          onRemove={() => undefined}
        />

        <BulkActionBar
          selectedCount={3}
          onAssign={() => undefined}
          onStatus={() => undefined}
          onClear={() => undefined}
          results={[
            { id: "b1", label: "ENG-41", status: "success" },
            { id: "b2", label: t("samples.issueOne"), status: "failed", message: t("samples.eventDetail") },
          ]}
          onRetryFailed={() => undefined}
        />

        <div className="grid gap-4 md:grid-cols-2">
          <div className="min-w-0 rounded-lg border border-border bg-card p-3">
            <Outline
              variant="sidebar"
              activeId="ext-2"
              items={[
                { id: "ext-1", title: t("samples.heading"), level: 1 },
                { id: "ext-2", title: t("samples.longEventTitle"), level: 2 },
                { id: "ext-3", title: t("samples.issueThree"), level: 2 },
              ]}
              onSelect={() => undefined}
            />
          </div>
          <Outline variant="sidebar" items={[]} />
        </div>

        <div className="grid gap-3 rounded-lg border border-border bg-card p-3">
          <div className="flex items-center gap-2">
            <NotificationBell data={{ unreadCount: 2, items: [], href: "#" }} live="live" />
            <NotificationBell data={{ unreadCount: 0, items: [], href: "#" }} live="connecting" />
          </div>
          <NotificationItem
            id="n1"
            actor={{ id: "u-ana", name: "Ana Novak" }}
            action={te("notificationVerb.mentioned")}
            projectKey="ENG"
            number={42}
            issueTitle={t("samples.issueOne")}
            excerpt={t("samples.eventDetail")}
            time="2m"
            unread
            priority="high"
            onSnooze={() => undefined}
            onArchive={() => undefined}
            onDone={() => undefined}
            onMarkRead={() => undefined}
          />
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="max-w-xs">
            <IssueCard
              projectKey="ENG"
              number={42}
              title={t("samples.issueOne")}
              type="story"
              priority="high"
              points={5}
              checklist={{ done: 2, total: 5 }}
              dueLabel="Dec 20"
              assignee={{ id: "u-ana", name: "Ana Novak" }}
            />
          </div>
          <DndContext>
            <div className="px-1">
              <BoardColumn id="todo" name={te("issueStatus.todo")} category="todo" count={7} points={21} wipLimit={5}>
                <div className="max-w-xs">
                  <IssueCard
                    projectKey="ENG"
                    number={42}
                    title={t("samples.issueThree")}
                    type="task"
                    priority="low"
                    toneClassName="border-l-2 border-l-destructive"
                  />
                </div>
              </BoardColumn>
            </div>
          </DndContext>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <ScopeChangeList
            partialHistory
            changes={[{ id: "s1", projectKey: "ENG", number: 44, title: t("samples.issueOne"), change: "added", points: 2, when: "Tue" }]}
          />
          <div className="flex flex-col gap-2">
            <ScopeChangeList changes={[]} />
            <ScopeChangeList loading />
          </div>
        </div>

        <EpicRow
          projectKey="ENG"
          number={10}
          title={t("samples.longEventTitle")}
          issueCount={8}
          points={8}
          completedPoints={3}
          partialHistory
          defaultExpanded
        />

        <div className="max-w-xl rounded-lg border border-border bg-card p-3">
          <CreateIssueExtraFields
            id="showcase-extra"
            status={extraStatus}
            onStatusChange={setExtraStatus}
            statuses={[
              { key: "todo", name: te("issueStatus.todo") },
              { key: "in_progress", name: te("issueStatus.in_progress") },
              { key: "done", name: te("issueStatus.done") },
            ]}
            dueDate={extraDue}
            onDueDateChange={setExtraDue}
            releaseId="rel-1"
            onReleaseChange={() => undefined}
            releases={[{ key: "rel-1", name: "v1.2" }]}
            componentId="comp-1"
            onComponentChange={() => undefined}
            components={[{ key: "comp-1", name: "Auth" }]}
            watcherIds={extraWatchers}
            onWatcherIdsChange={setExtraWatchers}
            watcherOptions={[
              { id: "ana", name: "Ana Novak" },
              { id: "rafi", name: "Rafi Sayed" },
              { id: "kenji", name: "Kenji Tanaka" },
              { id: "mira", name: "Mira Patel" },
              { id: "jo", name: "Jo Lee" },
            ]}
          />
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <NoAccessPage onRequestAccess={() => undefined} className="min-h-48" />
          <NoAccessPage requestPending onRequestAccess={() => undefined} className="min-h-48" />
        </div>

        <div>
          <StartSprintDialog />
          <span className="ml-2">
            <Button variant="secondary" disabled>
              {t("showcase.extensions")}
            </Button>
          </span>
        </div>

        <div className="flex flex-col gap-4 border-t border-border pt-5">
          <h3 className="text-base font-semibold">{t("showcase.analytics")}</h3>
          <ReportFilterBar
            workspaceSlug="demo"
            projects={[
              { value: "ENG", label: "Engineering" },
              { value: "AUTH", label: "Auth" },
            ]}
            types={[
              { value: "task", label: "Task" },
              { value: "bug", label: "Bug" },
              { value: "story", label: "Story" },
            ]}
            people={[
              { value: "u-ana", label: "Ana Novak" },
              { value: "u-rafi", label: "Rafi Sayed" },
            ]}
            initial={{ project: "", type: "", assignee: "", from: "2026-11-01", to: "2026-12-31" }}
            onApply={() => undefined}
          />
          <AgingList />
          <CycleTimeScatter />
          <ThroughputChart />
          <CreatedResolvedChart />
          <TimeInStatusChart />
          <LongestWaitsList waits={[]} />
          <WorkloadTable />
          <SprintCommitmentTable />
          <EstimateVarianceTable />
        </div>
      </div>
    </Section>
  );
}
