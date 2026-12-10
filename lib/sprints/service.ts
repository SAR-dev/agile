/**
 * Sprint domain barrel. Implementation lives in `./queries`, `./lifecycle`,
 * `./history` and `./burndown`; this file preserves the original import path
 * (`@/lib/sprints/service`) for existing callers.
 */
export { sprintBurndown } from "./burndown";
export { recordSprintJoin, recordSprintLeave } from "./history";
export { completeSprint, createSprint, deleteSprint, startSprint, updateSprint } from "./lifecycle";
export { getActiveSprint, getSprintScoped, listActiveForWorkspace, listForProject } from "./queries";
export type {
  ActiveSprintCard,
  ActiveSprintView,
  BurndownPoint,
  CompleteSprintInput,
  CompleteSprintResult,
  SprintInput,
  SprintStats,
} from "./types";
