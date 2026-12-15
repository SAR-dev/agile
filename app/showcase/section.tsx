import type * as React from "react";
import { Section as BaseSection } from "@/components/system/section";
import { type ShowcaseGroupId, useShowcaseGroup } from "./groups";

/**
 * One titled block of the showcase. `ShowcaseNav` discovers these through `data-showcase-section` and
 * links to their ids; `nav` gives the side nav a short label when the heading is too long for the sidebar.
 * `group` assigns the section to a chip-bar group: when a specific group is active, sections from
 * other groups render nothing (so the DOM-discovered nav only ever lists visible sections).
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
  const activeGroup = useShowcaseGroup();
  if (activeGroup !== "all" && activeGroup !== group) return null;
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
