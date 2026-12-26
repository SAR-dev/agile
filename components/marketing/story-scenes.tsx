import { Automation, Files, Wiki } from "./scenes/platform";
import { DayPlan, Discussions, Git, Team } from "./scenes/team";
import { Ai, Planning, Sprints, Tickets } from "./scenes/work";

/** One scene per landing story. `marks` are the steps at which the second and third caption light up; `ms` slows a scene whose steps need reading. */
export const SCENES = {
  ai: { scene: Ai, last: 5, marks: [1, 4], ms: 1100 },
  tickets: { scene: Tickets, last: 6, marks: [3, 5], ms: 1000 },
  planning: { scene: Planning, last: 5, marks: [2, 3], ms: 1100 },
  sprints: { scene: Sprints, last: 5, marks: [3, 4], ms: 1200 },
  git: { scene: Git, last: 6, marks: [3, 4], ms: 1000 },
  "day-plan": { scene: DayPlan, last: 7, marks: [2, 5], ms: 900 },
  team: { scene: Team, last: 4, marks: [1, 4], ms: 1100 },
  wiki: { scene: Wiki, last: 5, marks: [1, 2], ms: 1300 },
  discussions: { scene: Discussions, last: 6, marks: [2, 4], ms: 1200 },
  automation: { scene: Automation, last: 5, marks: [3, 4], ms: 1200 },
  files: { scene: Files, last: 5, marks: [3, 4], ms: 1100 },
} as const;
