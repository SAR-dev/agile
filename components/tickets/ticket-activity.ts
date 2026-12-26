import type { useTranslations } from "next-intl";
import type { ActivityEvent } from "@/components/tickets/activity-groups";
import { formatDate } from "@/lib/format/date";
import { formatMinutes } from "@/lib/format/duration";
import { eventField } from "@/lib/tickets/event-refs";
import type { TicketEvent } from "@/lib/tickets/types";

type TicketsTranslator = ReturnType<typeof useTranslations<"tickets">>;
type EnumsTranslator = ReturnType<typeof useTranslations<"enums">>;

const FIELD_LABEL_KEYS = {
  title: "fieldTitle",
  type: "fieldType",
  priority: "fieldPriority",
  status: "fieldStatus",
  assigneeId: "fieldAssignee",
  sprintId: "fieldSprint",
  releaseId: "fieldRelease",
  componentId: "fieldComponent",
  parentId: "fieldParent",
  startDate: "fieldStartDate",
  dueDate: "fieldDueDate",
  project: "fieldProject",
  estimate: "fieldEstimate",
  description: "fieldDescription",
  rank: "fieldRank",
} as const;
type FieldLabelKey = (typeof FIELD_LABEL_KEYS)[keyof typeof FIELD_LABEL_KEYS];

const COMMENT_ACTION_KEYS = {
  comment_resolved: "activityCommentResolved",
  comment_reopened: "activityCommentReopened",
  comment_pinned: "activityCommentPinned",
  comment_unpinned: "activityCommentUnpinned",
} as const;

/** A value longer than this is cut, so one edit never fills the timeline. */
const MAX_VALUE_LENGTH = 60;
/** Fields whose before/after values mean nothing to a reader. */
const QUIET_FIELDS = new Set(["rank", "description"]);

type Lookup = {
  people: { id: string; name: string }[];
  names: Record<string, string>;
  locale: string;
  t: TicketsTranslator;
  enumLabels: Record<string, string>;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function enumLabelsFor(te: EnumsTranslator): Record<string, string> {
  return {
    todo: te("ticketStatus.todo"),
    in_progress: te("ticketStatus.in_progress"),
    done: te("ticketStatus.done"),
    highest: te("priority.highest"),
    high: te("priority.high"),
    medium: te("priority.medium"),
    low: te("priority.low"),
    lowest: te("priority.lowest"),
    story: te("ticketType.story"),
    bug: te("ticketType.bug"),
    task: te("ticketType.task"),
    epic: te("ticketType.epic"),
    subtask: te("ticketType.subtask"),
  };
}

function shorten(text: string): string {
  return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH - 1).trimEnd()}…` : text;
}

/** A payload value as a name, a translated enum word, a date, or "none". Never a raw id. */
function describeValue(value: unknown, lookup: Lookup, words = false): string {
  const { t, people, names, locale, enumLabels } = lookup;
  if (value === null || value === undefined || value === "") return t("valueNone");
  if (typeof value === "string") {
    const known = names[value] ?? people.find((person) => person.id === value)?.name;
    if (known) return known;
    // A record that no longer exists has no name to show; never show its id.
    if (UUID_RE.test(value)) return t("valueUnknown");
    if (ISO_DATE_RE.test(value)) return formatDate(value, locale);
    const enumLabel = enumLabels[value];
    if (enumLabel) return enumLabel;
    // Status keys (`in_review`) read as words; free text (a title) is left as typed.
    if (words || /^[a-z]+(_[a-z]+)+$/.test(value)) return capitalize(value.replaceAll("_", " "), locale);
    return shorten(value);
  }
  if (typeof value === "boolean") return value ? t("valueYes") : t("valueNo");
  if (typeof value === "number") return String(value);
  if (Array.isArray(value))
    return value.length === 0 ? t("valueNone") : shorten(value.map((item) => describeValue(item, lookup, words)).join(", "));
  return t("valueUnknown");
}

function capitalize(text: string, locale: string): string {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

type Wording = { action: string; detail?: string; standalone?: boolean };

/** One event as `action` + `detail`; the actor's name goes in front when it is rendered. */
function wordEvent(event: TicketEvent, lookup: Lookup): Wording {
  const { t, locale } = lookup;
  const payload = event.payload ?? {};
  const str = (key: string) => (typeof payload[key] === "string" ? (payload[key] as string) : null);

  switch (event.type) {
    case "created":
      return { action: t("activityCreatedTicket"), standalone: true };
    case "deleted":
      return { action: payload.to === false ? t("activityRestored") : t("activityDeleted"), standalone: true };
    case "comment_added":
      return { action: t("activityCommented") };
    case "comment_resolved":
    case "comment_reopened":
    case "comment_pinned":
    case "comment_unpinned": {
      const excerpt = lookup.names[str("commentId") ?? ""];
      const detail = excerpt === undefined ? t("activityDeletedComment") : shorten(excerpt) || undefined;
      return { action: t(COMMENT_ACTION_KEYS[event.type]), detail, standalone: true };
    }
    case "label_added":
    case "label_removed": {
      const name = lookup.names[str("labelId") ?? ""];
      const added = event.type === "label_added";
      if (name) return { action: t(added ? "activityAddedNamedLabel" : "activityRemovedNamedLabel", { name }) };
      return { action: t(added ? "activityAddedLabel" : "activityRemovedLabel") };
    }
    case "link_added":
      return { action: t("activityLinked", { key: str("ticketKey") ?? t("activityAnTicket") }) };
    case "link_removed":
      return { action: t("activityUnlinked", { key: str("ticketKey") ?? t("activityAnTicket") }) };
    case "attachment_added":
      return { action: t("activityAttached", { name: str("filename") ?? t("activityAFile") }) };
    case "worklog_added":
    case "worklog_removed": {
      const minutes = typeof payload.minutes === "number" ? payload.minutes : null;
      if (minutes === null) return { action: t("activityUpdated") };
      const time = formatMinutes(minutes);
      return { action: t(event.type === "worklog_added" ? "activityWorklogAdded" : "activityWorklogRemoved", { time }) };
    }
    case "checklist_changed": {
      const label = str("label") ?? "";
      const act = str("action");
      if (act === "added") return { action: t("activityChecklistAdded", { label }) };
      if (act === "removed") return { action: t("activityChecklistRemoved", { label }) };
      if (act === "moved") return { action: t("activityChecklistMoved", { label }) };
      if (act === "toggled")
        return { action: payload.done === true ? t("activityChecklistDone", { label }) : t("activityChecklistUndone", { label }) };
      return { action: t("activityChecklistChanged", { label }) };
    }
    case "dev_link_added":
      return { action: t("activityDevLinkAdded", { label: str("title") ?? t("activityDevLink") }) };
    case "dev_link_removed":
      return { action: t("activityDevLinkRemoved", { label: str("title") ?? t("activityDevLink") }) };
    case "dev_link_updated":
      return { action: t("activityDevLinkUpdated", { label: str("title") ?? t("activityDevLink") }) };
    default:
      break;
  }

  const field = eventField(event.type, payload);
  if (!field) return { action: t("activityUpdated") };

  if (field === "description") return { action: t("activityEditedDescription") };
  if (field === "triage" && payload.to === false) return { action: t("activityTriaged") };

  const custom = field.startsWith("custom:");
  const labelKey: FieldLabelKey | undefined = FIELD_LABEL_KEYS[field as keyof typeof FIELD_LABEL_KEYS];
  const label = custom ? (str("label") ?? field.slice("custom:".length)) : labelKey ? t(labelKey) : field.replaceAll("_", " ");
  const action = t("activityChangedField", { field: capitalize(label, locale) });
  if (QUIET_FIELDS.has(field) || !("to" in payload)) return { action };
  const words = field === "status";
  const after = describeValue(payload.to, lookup, words);
  if (!("from" in payload)) return { action, detail: after };
  return { action, detail: `${describeValue(payload.from, lookup, words)} → ${after}` };
}

/**
 * Newest-first ticket events as entries a person can read: one short sentence each, names instead
 * of ids, and no raw event type or "Someone" anywhere.
 */
export function activityFrom(
  events: TicketEvent[],
  people: { id: string; name: string }[],
  locale: string,
  t: TicketsTranslator,
  te: EnumsTranslator,
): ActivityEvent[] {
  const enumLabels = enumLabelsFor(te);
  return events.map((event) => {
    const wording = wordEvent(event, { people, names: event.names ?? {}, locale, t, enumLabels });
    return { id: event.id, actor: event.actor, at: event.createdAt, ...wording };
  });
}
