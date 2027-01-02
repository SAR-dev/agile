/** Edits to a workflow before it is saved. Client-safe and free of React. */
import type { TransitionConditions, WorkflowEdge } from "./workflow-conditions";

export type WorkflowDraft = { name: string; statusIds: string[]; transitions: WorkflowEdge[] };

const same = (edge: WorkflowEdge, from: string | null, to: string) => edge.fromStatusId === from && edge.toStatusId === to;
const plain = (from: string | null, to: string): WorkflowEdge => ({ fromStatusId: from, toStatusId: to, name: null, conditions: {} });

export const hasEdge = (draft: WorkflowDraft, from: string | null, to: string) => draft.transitions.some((edge) => same(edge, from, to));

export function setEdge(draft: WorkflowDraft, from: string | null, to: string, on: boolean): WorkflowDraft {
  if (on === hasEdge(draft, from, to)) return draft;
  const transitions = on ? [...draft.transitions, plain(from, to)] : draft.transitions.filter((edge) => !same(edge, from, to));
  return { ...draft, transitions };
}

export function setConditions(draft: WorkflowDraft, from: string | null, to: string, conditions: TransitionConditions): WorkflowDraft {
  return { ...draft, transitions: draft.transitions.map((edge) => (same(edge, from, to) ? { ...edge, conditions } : edge)) };
}

/** A new status can be entered from anywhere until the owner says otherwise. */
export function addStatus(draft: WorkflowDraft, statusId: string): WorkflowDraft {
  if (draft.statusIds.includes(statusId)) return draft;
  return setEdge({ ...draft, statusIds: [...draft.statusIds, statusId] }, null, statusId, true);
}

export function removeStatus(draft: WorkflowDraft, statusId: string): WorkflowDraft {
  return {
    ...draft,
    statusIds: draft.statusIds.filter((id) => id !== statusId),
    transitions: draft.transitions.filter((edge) => edge.fromStatusId !== statusId && edge.toStatusId !== statusId),
  };
}

/** Swaps a status with its neighbour among the `visible` ones; hidden (archived) ones stay put. */
export function moveStatus(draft: WorkflowDraft, statusId: string, step: -1 | 1, visible: ReadonlySet<string>): WorkflowDraft {
  const shown = draft.statusIds.filter((id) => visible.has(id));
  const other = shown[shown.indexOf(statusId) + step];
  if (!shown.includes(statusId) || !other) return draft;
  const statusIds = draft.statusIds.map((id) => (id === statusId ? other : id === other ? statusId : id));
  return { ...draft, statusIds };
}

/** Conditions with the empty groups left out, as they are stored. */
export function tidyConditions({ who, must, after }: TransitionConditions): TransitionConditions {
  const requiredFields = must?.requiredFields ?? [];
  const rules = {
    ...(requiredFields.length > 0 ? { requiredFields } : {}),
    ...(must?.subtasksDone ? { subtasksDone: true } : {}),
  };
  return {
    ...(who && who.length > 0 ? { who } : {}),
    ...(Object.keys(rules).length > 0 ? { must: rules } : {}),
    ...(after && after.length > 0 ? { after } : {}),
  };
}
