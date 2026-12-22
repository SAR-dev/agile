"use client";

import { useTranslations } from "next-intl";
import { ConflictDemo, EditorToolsDemo, SpaceAccessDemo, TemplateDemo, VersionsDemo } from "@/app/showcase/demos/wiki-demos";
import { IssueChip } from "@/components/issues/issue-chip";
import { DiagramsDemo } from "./diagrams-demo";
import { FeatureTabs } from "./feature-tabs";
import { RICH } from "./highlight";
import { Container, SectionHeading } from "./sections";

/** Issue chips as a page shows them: the status lozenge is the issue's current state. */
function LiveChipsDemo() {
  const t = useTranslations("landing");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <IssueChip projectKey="DEMO" number={1} title={t("demoIssues.login500")} category="todo" statusName="To do" />
      <IssueChip projectKey="DEMO" number={2} title={t("demoIssues.boardOverflow")} category="doing" statusName="In progress" />
      <IssueChip projectKey="DEMO" number={3} title={t("demoIssues.sprintCsv")} category="done" statusName="Done" />
    </div>
  );
}

/** Wiki: one switcher over the real editor components, each demo mounted on first view. */
export function WikiShowcase() {
  const t = useTranslations("landing");
  return (
    <section id="wiki" aria-labelledby="wiki-title" className="scroll-mt-4 border-b border-border">
      <Container className="flex flex-col gap-8 py-12 md:py-16">
        <SectionHeading id="wiki-title" eyebrow={t("nav.wiki")} title={t("wikiShowcase.heading")}>
          {t.rich("wikiShowcase.intro", RICH)}
        </SectionHeading>
        <FeatureTabs
          layoutId="wiki-tabs"
          tabs={[
            {
              id: "publish",
              label: t("wikiShowcase.tabs.publish.label"),
              benefit: t.rich("wikiShowcase.tabs.publish.benefit", RICH),
              detail: t.rich("wikiShowcase.tabs.publish.detail", RICH),
              demo: <ConflictDemo />,
            },
            {
              id: "history",
              label: t("wikiShowcase.tabs.history.label"),
              benefit: t.rich("wikiShowcase.tabs.history.benefit", RICH),
              demo: <VersionsDemo />,
            },
            {
              id: "write",
              label: t("wikiShowcase.tabs.write.label"),
              benefit: t.rich("wikiShowcase.tabs.write.benefit", RICH),
              demo: (
                <div className="flex flex-col gap-3">
                  <TemplateDemo />
                  <EditorToolsDemo />
                </div>
              ),
            },
            {
              id: "chips",
              label: t("wikiShowcase.tabs.chips.label"),
              benefit: t.rich("wikiShowcase.tabs.chips.benefit", RICH),
              demo: <LiveChipsDemo />,
            },
            {
              id: "diagrams",
              label: t("wikiShowcase.tabs.diagrams.label"),
              benefit: t.rich("wikiShowcase.tabs.diagrams.benefit", RICH),
              demo: <DiagramsDemo />,
            },
            {
              id: "trust",
              label: t("wikiShowcase.tabs.trust.label"),
              benefit: t.rich("wikiShowcase.tabs.trust.benefit", RICH),
              demo: <SpaceAccessDemo />,
            },
          ]}
        />
      </Container>
    </section>
  );
}
