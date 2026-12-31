/** The Day plan tabs, as `?view=` in the URL. */
export const DAY_PLAN_VIEWS = ["mine", "team", "reports"] as const;
export type DayPlanView = (typeof DAY_PLAN_VIEWS)[number];

/** Anything unknown, repeated or missing opens My day. */
export function parseDayPlanView(value: string | string[] | undefined): DayPlanView {
  return DAY_PLAN_VIEWS.find((view) => view === value) ?? "mine";
}
