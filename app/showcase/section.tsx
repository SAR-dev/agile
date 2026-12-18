import type * as React from "react";
import { Section as BaseSection } from "@/components/system/section";
import type { ShowcaseGroupId } from "./groups";

/**
 * One titled block of the showcase. `ShowcaseNav` discovers these through `data-showcase-section` and
 * links to their ids; `nav` gives the side nav a short label when the heading is too long for the sidebar.
 * `group` files the section under that group's heading in the side nav (it never hides anything).
 */
export function Section({
  title,
  nav,
  group,
  children,
}: {
  title: string;
  nav?: string;
  group: ShowcaseGroupId;
  children: React.ReactNode;
}) {
  return (
    <BaseSection
      showcase
      group={group}
      title={title}
      navLabel={nav}
      titleClassName="text-lg font-semibold text-balance"
      className="scroll-mt-16 gap-3 border-b border-border py-6 lg:scroll-mt-6"
    >
      {children}
    </BaseSection>
  );
}
