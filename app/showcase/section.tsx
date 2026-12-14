import type * as React from "react";
import { Section as BaseSection } from "@/components/system/section";

/** One titled block of the showcase. `ShowcaseNav` discovers these through `data-showcase-section` and links to their ids. */
export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <BaseSection
      showcase
      title={title}
      titleClassName="text-lg font-semibold text-balance"
      className="scroll-mt-16 gap-3 border-b border-border py-6 lg:scroll-mt-6"
    >
      {children}
    </BaseSection>
  );
}
