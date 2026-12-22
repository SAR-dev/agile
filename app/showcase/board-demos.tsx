"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { BacklogDemo, BoardDragDemo, EpicsDemo, SprintsDemo } from "@/app/showcase/demos/board-demos";
import { BurndownChart } from "@/components/board/burndown-chart";
import { CumulativeFlowChart } from "@/components/board/cumulative-flow-chart";
import { ScopeChangeList } from "@/components/board/scope-change-list";
import { SwimlaneHeader } from "@/components/board/swimlane-header";
import { VelocityChart } from "@/components/board/velocity-chart";
import { Section } from "./section";

/** Every board component, with local-state examples only. */
export default function BoardShowcase() {
  const t = useTranslations("showcase.board");
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="flex flex-col">
      <Section title={t("sectionColumns")} nav={t("sectionColumnsNav")} group="board">
        <BoardDragDemo />
      </Section>

      <Section title={t("sectionSwimlanes")} group="board">
        <SwimlaneHeader
          groupBy="assignee"
          label="Rafi Sayed"
          avatar={{ id: "u1", name: "Rafi Sayed" }}
          count={5}
          points={11}
          collapsed={collapsed}
          onToggle={() => setCollapsed((value) => !value)}
        />
        <div className="pl-8 text-sm text-muted-foreground">{t("swimlaneCount", { count: 5 })}</div>
        <SwimlaneHeader groupBy="epic" label="Authentication hardening" count={4} points={13} />
      </Section>

      <Section title={t("sectionBacklog")} group="board">
        <BacklogDemo />
      </Section>

      <Section title={t("sectionSprintDialogs")} group="board">
        <SprintsDemo />
      </Section>

      <Section title={t("sectionEpics")} group="board">
        <EpicsDemo />
      </Section>

      <Section title={t("sectionBurndown")} group="board">
        <BurndownChart />
      </Section>

      <Section title={t("sectionVelocity")} group="board">
        <VelocityChart />
      </Section>

      <Section title={t("sectionCumulativeFlow")} group="board">
        <CumulativeFlowChart />
      </Section>

      <Section title={t("sectionScopeChanges")} group="board">
        <ScopeChangeList />
      </Section>
    </div>
  );
}
