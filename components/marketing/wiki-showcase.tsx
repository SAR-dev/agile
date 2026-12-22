"use client";

import { useTranslations } from "next-intl";
import { ConflictDemo, SpaceAccessDemo, VersionsDemo } from "@/app/showcase/demos/wiki-demos";
import { DiagramsDemo } from "./diagrams-demo";
import { FeatureTabs } from "./feature-tabs";
import { RICH } from "./highlight";
import { Container, SectionHeading } from "./sections";

/** A read-only page excerpt: real prose styles, a callout and the two diagram engines. */
function WriteDemo() {
  const t = useTranslations("landing");
  return (
    <div className="wiki-prose flex max-w-none flex-col">
      <h2>{t("wikiShowcase.writeDemo.heading")}</h2>
      <p>{t.rich("wikiShowcase.writeDemo.intro", RICH)}</p>
      <div data-panel="warning" className="wiki-panel">
        <p>{t("wikiShowcase.writeDemo.panel")}</p>
      </div>
      <ol>
        <li>{t("wikiShowcase.writeDemo.step1")}</li>
        <li>{t("wikiShowcase.writeDemo.step2")}</li>
        <li>{t("wikiShowcase.writeDemo.step3")}</li>
      </ol>
      <DiagramsDemo />
    </div>
  );
}

/** Wiki: one switcher over the real editor components. */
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
              demo: <WriteDemo />,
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
