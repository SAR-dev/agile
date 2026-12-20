/** Newest events the issue detail loads up front; older ones are fetched a page at a time. */
export const EVENT_WINDOW = 200;

/** Which records an issue event's payload points at, so their names can be looked up in one batch. */

export type EventRefKind = "user" | "sprint" | "release" | "component" | "label" | "issue";
export type EventRef = { kind: EventRefKind; id: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FIELD_KIND: Record<string, EventRefKind> = {
  assigneeId: "user",
  sprintId: "sprint",
  releaseId: "release",
  componentId: "component",
  parentId: "issue",
};

/** Older rows used one event type per field; they carry no `field` in the payload. */
const LEGACY_TYPE_FIELD: Record<string, string> = {
  assigned: "assigneeId",
  sprint_changed: "sprintId",
  parent_changed: "parentId",
};

/** The field a change event is about (`priority`, `sprintId`, ...), or null for other events. */
export function eventField(type: string, payload: Record<string, unknown>): string | null {
  if (typeof payload.field === "string") return payload.field;
  return LEGACY_TYPE_FIELD[type] ?? null;
}

/** Every id in the payload that names a record. Anything that is not a UUID is ignored. */
export function eventRefs(type: string, payload: Record<string, unknown>): EventRef[] {
  const refs: EventRef[] = [];
  const add = (kind: EventRefKind, value: unknown) => {
    if (typeof value === "string" && UUID_RE.test(value)) refs.push({ kind, id: value });
  };
  if (type === "label_added" || type === "label_removed") {
    add("label", payload.labelId);
    return refs;
  }
  const field = eventField(type, payload);
  const kind = field ? FIELD_KIND[field] : undefined;
  if (kind) {
    add(kind, payload.from);
    add(kind, payload.to);
  }
  return refs;
}
