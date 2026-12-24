/**
 * Showcase groups: the side nav on `/showcase` lists sections under these headings, in this order.
 * Section → group assignment lives on each `<Section group=...>` call, so moving a section between
 * groups is a one-prop change.
 */
export const SHOWCASE_GROUPS = [
  { id: "foundations", labelKey: "groupFoundations" },
  { id: "tickets", labelKey: "groupTickets" },
  { id: "board", labelKey: "groupBoard" },
  { id: "wiki", labelKey: "groupWiki" },
  { id: "home", labelKey: "groupHome" },
  { id: "workflow", labelKey: "groupWorkflow" },
  { id: "settings", labelKey: "groupSettings" },
  { id: "auth", labelKey: "groupAuth" },
  { id: "misc", labelKey: "groupMisc" },
] as const;

export type ShowcaseGroupId = (typeof SHOWCASE_GROUPS)[number]["id"];

export function isShowcaseGroupId(value: string | undefined): value is ShowcaseGroupId {
  return SHOWCASE_GROUPS.some((group) => group.id === value);
}
