/** Transition conditions and the rule for which transition governs a move. Client-safe (no DB imports). */
import { z } from "zod";
import { TRANSITION_REQUIRED_FIELDS } from "./transition-required-fields";

export const TRANSITION_ACTORS = ["assignee", "reporter", "lead", "owner"] as const;
export type TransitionActor = (typeof TRANSITION_ACTORS)[number];

/** What happens once the move is made; the same shapes automation actions use. */
const afterAction = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("assign"), assigneeId: z.union([z.literal("reporter"), z.uuid()]) }),
  z.strictObject({ type: z.literal("add_comment"), body: z.string().trim().min(1).max(10000) }),
]);

export const transitionConditionsSchema = z.strictObject({
  /** Who can move: any one of these. Empty or absent means anyone who may edit. */
  who: z.array(z.enum(TRANSITION_ACTORS)).optional(),
  must: z
    .strictObject({
      requiredFields: z.array(z.enum(TRANSITION_REQUIRED_FIELDS)).optional(),
      subtasksDone: z.boolean().optional(),
    })
    .optional(),
  after: z
    .array(afterAction)
    .max(2)
    .refine((actions) => new Set(actions.map((action) => action.type)).size === actions.length, "Each action can appear once")
    .optional(),
});
export type TransitionConditions = z.infer<typeof transitionConditionsSchema>;

export type WorkflowEdge = {
  fromStatusId: string | null;
  toStatusId: string;
  name: string | null;
  conditions: TransitionConditions;
};

export type Workflow = {
  id: string;
  /** Mirrors a ticket type's old rules, so it stays as strict as they were. */
  legacy: boolean;
  statusIds: ReadonlySet<string>;
  edges: readonly WorkflowEdge[];
};

/**
 * The transition that governs a move, or null when the workflow refuses it.
 * A named `from` wins over "any status". A ticket in a status the workflow
 * does not use (it changed project or type) may enter through any transition
 * into the target, so it cannot get stuck; old per-type rules never did that.
 */
export function pickTransition(workflow: Workflow, fromStatusId: string | null, toStatusId: string): WorkflowEdge | null {
  const into = workflow.edges.filter((edge) => edge.toStatusId === toStatusId);
  const exact = into.find((edge) => edge.fromStatusId === fromStatusId) ?? into.find((edge) => edge.fromStatusId === null);
  if (exact) return exact;
  const outside = !workflow.legacy && (fromStatusId === null || !workflow.statusIds.has(fromStatusId));
  return outside ? (into[0] ?? null) : null;
}
