"use client";

import { useTranslations } from "next-intl";
import { ConflictDemo, SpaceAccessDemo, VersionsDemo } from "@/app/showcase/demos/wiki-demos";
import { DiagramsDemo } from "./diagrams-demo";
import { FeatureTabs } from "./feature-tabs";
import { RICH } from "./highlight";
import { Container, SectionHeading } from "./sections";

/** A read-only page excerpt: the app's own architecture, with a stored diagram like a real page has. */
function WriteDemo() {
  const t = useTranslations("landing");
  return (
    <div className="wiki-prose flex max-w-none flex-col">
      <h2>{t("wikiShowcase.writeDemo.heading")}</h2>
      <p>{t.rich("wikiShowcase.writeDemo.intro", RICH)}</p>
      <div data-panel="info" className="wiki-panel">
        <p>{t.rich("wikiShowcase.writeDemo.panel", RICH)}</p>
      </div>
      <ul>
        <li>{t("wikiShowcase.writeDemo.step1")}</li>
        <li>{t("wikiShowcase.writeDemo.step2")}</li>
        <li>{t("wikiShowcase.writeDemo.step3")}</li>
      </ul>
      <figure className="overflow-hidden rounded-lg border border-border bg-card">
        {/* biome-ignore lint/performance/noImgElement: bundled sample asset, no optimization needed */}
        <img
          src="/showcase/sample-diagram.svg"
          alt={t("wikiShowcase.writeDemo.diagramAlt")}
          className="h-44 w-full bg-muted/30 object-contain"
        />
        <figcaption className="px-3 py-2 text-sm font-medium">{t("wikiShowcase.writeDemo.diagramCaption")}</figcaption>
      </figure>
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
              demo: (
                <div className="[&_[data-slot=table-container]]:overflow-hidden">
                  <VersionsDemo />
                </div>
              ),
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
