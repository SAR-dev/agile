"use client";

import { useTranslations } from "next-intl";
import { ConflictDemo, EditorToolsDemo, SpaceAccessDemo, TemplateDemo, VersionsDemo } from "@/app/showcase/demos/wiki-demos";
import { MeetingsShowcase } from "./meetings-demos";
import { Section } from "./section";

export function WikiDemosExtra() {
  const t = useTranslations("showcase.wikiExtra");

  return (
    <>
      <Section title={t("sectionDraftConflicts")} group="wiki">
        <ConflictDemo />
      </Section>

      <Section title={t("sectionTemplatePicker")} group="wiki">
        <TemplateDemo />
      </Section>

      <Section title={t("sectionVersions")} group="wiki">
        <VersionsDemo />
      </Section>

      <Section title={t("sectionSpaceAccess")} group="wiki">
        <SpaceAccessDemo />
      </Section>

      <Section title={t("sectionEditorTools")} group="wiki">
        <EditorToolsDemo />
      </Section>

      <MeetingsShowcase />
    </>
  );
}
