import type { useTranslations } from "next-intl";
import type { ActivityEvent } from "@/components/issues/activity-log";
import { formatDateTime } from "@/lib/format/date";
import type { IssueEvent } from "@/lib/issues/types";

type IssuesTranslator = ReturnType<typeof useTranslations<"issues">>;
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
  dueDate: "fieldDueDate",
  project: "fieldProject",
  estimate: "fieldEstimate",
  description: "fieldDescription",
} as const;
type FieldLabelKey = (typeof FIELD_LABEL_KEYS)[keyof typeof FIELD_LABEL_KEYS];

/** A payload value as a person's name, a translated enum word, or "none". */
function describeValue(value: unknown, people: { id: string; name: string }[], t: IssuesTranslator, te: EnumsTranslator): string {
  if (value === null || value === undefined || value === "") return t("valueNone");
  if (typeof value === "string") {
    const person = people.find((entry) => entry.id === value);
    if (person) return person.name;
    // A bare UUID has no name here; never show the raw id in the timeline.
    if (value.length === 36 && value.includes("-")) return t("valueSomeone");
    const enumLabels: Record<string, string> = {
      todo: te("issueStatus.todo"),
      in_progress: te("issueStatus.in_progress"),
      done: te("issueStatus.done"),
      highest: te("priority.highest"),
      high: te("priority.high"),
      medium: te("priority.medium"),
      low: te("priority.low"),
      lowest: te("priority.lowest"),
      story: te("issueType.story"),
      bug: te("issueType.bug"),
      task: te("issueType.task"),
      epic: te("issueType.epic"),
      subtask: te("issueType.subtask"),
    };
    const enumLabel = enumLabels[value];
    if (enumLabel) return enumLabel;
    const words = value.replaceAll("_", " ");
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  if (typeof value === "boolean") return value ? t("valueYes") : t("valueNo");
  return String(value);
}

/** "changed priority from Medium to High", not "field changed". */
export function activityFrom(
  events: IssueEvent[],
  people: { id: string; name: string }[],
  locale: string,
  t: IssuesTranslator,
  te: EnumsTranslator,
): ActivityEvent[] {
  return events.map((event) => {
    const payload = event.payload ?? {};
    const issueKey = typeof payload.issueKey === "string" ? payload.issueKey : null;
    const field = typeof payload.field === "string" ? payload.field : null;
    const from = "from" in payload ? payload.from : undefined;
    const to = "to" in payload ? payload.to : undefined;

    let action: string;
    if (event.type === "link_added") action = t("activityLinked", { key: issueKey ?? t("activityAnIssue") });
    else if (event.type === "link_removed") action = t("activityUnlinked", { key: issueKey ?? t("activityAnIssue") });
    else if ((event.type === "field_changed" || event.type === "status_changed") && field) {
      const labelKey: FieldLabelKey | undefined = FIELD_LABEL_KEYS[field as keyof typeof FIELD_LABEL_KEYS];
      const label = labelKey ? t(labelKey) : field.replaceAll("_", " ");
      const before = describeValue(from, people, t, te);
      const after = describeValue(to, people, t, te);
      action =
        from !== undefined && to !== undefined
          ? t("activityChangedFromTo", { field: label, from: before, to: after })
          : t("activityChangedField", { field: label });
    } else if (event.type === "attachment_added" && typeof payload.filename === "string") {
      action = t("activityAttached", { name: payload.filename });
    } else if (event.type === "checklist_changed") {
      const label = typeof payload.label === "string" ? payload.label : "";
      const act = typeof payload.action === "string" ? payload.action : "";
      if (act === "added") action = t("activityChecklistAdded", { label });
      else if (act === "removed") action = t("activityChecklistRemoved", { label });
      else if (act === "moved") action = t("activityChecklistMoved", { label });
      else if (act === "toggled")
        action = payload.done === true ? t("activityChecklistDone", { label }) : t("activityChecklistUndone", { label });
      else action = t("activityChecklistChanged", { label });
    } else if (event.type === "dev_link_added")
      action = t("activityDevLinkAdded", { label: typeof payload.title === "string" ? payload.title : t("activityDevLink") });
    else if (event.type === "dev_link_updated")
      action = t("activityDevLinkUpdated", { label: typeof payload.title === "string" ? payload.title : t("activityDevLink") });
    else if (event.type === "label_added") action = t("activityAddedLabel");
    else if (event.type === "label_removed") action = t("activityRemovedLabel");
    else if (event.type === "created") action = t("activityCreatedIssue");
    else if (event.type === "assigned") action = t("activityChangedAssignee");
    else action = event.type.replaceAll("_", " ");

    return { id: event.id, actor: event.actor, action, at: formatDateTime(event.createdAt, locale) };
  });
}
