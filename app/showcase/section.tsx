import type * as React from "react";
import { Section as BaseSection } from "@/components/system/section";

/**
 * One titled block of the showcase. `ShowcaseNav` discovers these through `data-showcase-section` and
 * links to their ids; `nav` gives the side nav a short label when the heading is too long for the sidebar.
 */
export function Section({ title, nav, children }: { title: string; nav?: string; children: React.ReactNode }) {
  return (
    <BaseSection
      showcase
      title={title}
      navLabel={nav}
      titleClassName="text-lg font-semibold text-balance"
      className="scroll-mt-16 gap-3 border-b border-border py-6 lg:scroll-mt-6"
    >
      {children}
    </BaseSection>
  );
}
