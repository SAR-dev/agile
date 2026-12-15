import { createContext, useContext } from "react";

/**
 * Showcase groups: the chip bar on `/showcase` filters the page to one group at a time.
 * `"all"` (the default) shows every section — the original flat catalogue. Section → group
 * assignment lives on each `<Section group=...>` call, so moving a section between groups
 * is a one-prop change.
 */
export const SHOWCASE_GROUPS = [
  { id: "foundations", labelKey: "groupFoundations" },
  { id: "issues", labelKey: "groupIssues" },
  { id: "board", labelKey: "groupBoard" },
  { id: "wiki", labelKey: "groupWiki" },
  { id: "home", labelKey: "groupHome" },
  { id: "workflow", labelKey: "groupWorkflow" },
  { id: "settings", labelKey: "groupSettings" },
  { id: "auth", labelKey: "groupAuth" },
  { id: "misc", labelKey: "groupMisc" },
] as const;

export type ShowcaseGroupId = (typeof SHOWCASE_GROUPS)[number]["id"];
export type ShowcaseGroupChoice = "all" | ShowcaseGroupId;

/** Active group for the page; defaults to `"all"` so direct renders (tests, lazy chunks) show everything. */
export const ShowcaseGroupContext = createContext<ShowcaseGroupChoice>("all");

export function useShowcaseGroup(): ShowcaseGroupChoice {
  return useContext(ShowcaseGroupContext);
}
