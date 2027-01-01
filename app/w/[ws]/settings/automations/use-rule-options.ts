"use client";

import { useTranslations } from "next-intl";
import type { BuilderOption } from "@/components/automations/action-row";
import { WATCHABLE_FIELDS } from "@/lib/automations/evaluate";
import { AUTOMATION_ACTION_LABELS, LINK_RELATIONS, PRIORITIES, STATUS_CATEGORIES } from "./rule-constants";
import type { RuleFormData } from "./rule-types";

/** Translated picker options for the rule builder. */
export function useRuleOptions({ statuses, types, options }: RuleFormData) {
  const t = useTranslations("workspace");
  const ti = useTranslations("tickets");
  const te = useTranslations("enums");

  const { members, sprints, releases, components, templates, labels, chatChannels, customFields } = options;
  const customFieldOptions = customFields.map((field) => ({ value: `custom:${field.key}`, label: field.label }));
  const shared = [
    { value: "priority", label: ti("fieldPriority") },
    { value: "assigneeId", label: ti("fieldAssignee") },
    { value: "sprintId", label: ti("fieldSprint") },
    { value: "releaseId", label: ti("fieldRelease") },
    { value: "componentId", label: ti("fieldComponent") },
    { value: "dueDate", label: ti("fieldDueDate") },
  ];
  const fieldOptions: BuilderOption[] = [
    { value: "status", label: ti("fieldStatus") },
    { value: "category", label: t("ruleFieldCategory") },
    { value: "type", label: ti("fieldType") },
    ...shared,
    { value: "label", label: ti("fieldLabels") },
    { value: "dueWithinDays", label: t("ruleFieldDueWithinDays") },
    ...customFieldOptions,
  ];

  const watchedLabels: Record<(typeof WATCHABLE_FIELDS)[number], string> = {
    title: ti("fieldTitle"),
    description: ti("fieldDescription"),
    type: ti("fieldType"),
    priority: ti("fieldPriority"),
    assigneeId: ti("fieldAssignee"),
    sprintId: ti("fieldSprint"),
    releaseId: ti("fieldRelease"),
    componentId: ti("fieldComponent"),
    parentId: ti("fieldParent"),
    estimate: ti("fieldEstimate"),
    startDate: ti("fieldStartDate"),
    dueDate: ti("fieldDueDate"),
    label: ti("fieldLabels"),
  };
  // Offered only under the trigger that supplies them.
  const eventFieldOptions: BuilderOption[] = [
    { value: "changedField", label: t("ruleFieldChangedField") },
    { value: "commentAuthor", label: t("ruleFieldCommentAuthor") },
    { value: "commentText", label: t("ruleFieldCommentText") },
    { value: "prDraft", label: t("ruleFieldPrDraft") },
    { value: "openPullRequests", label: t("ruleFieldOpenPullRequests") },
  ];

  // Actions that assign do not offer deactivated people; conditions and notifications still name them.
  const assignees = members.map((member) => ({ ...member, hidden: member.deactivated }));
  const statusOptions = statuses.map((status) => ({ value: status.key, label: status.name }));
  const valueOptions: Record<string, BuilderOption[]> = {
    status: statusOptions,
    category: STATUS_CATEGORIES.map((value) => ({ value, label: te(`ticketStatus.${value === "doing" ? "in_progress" : value}`) })),
    type: types.map((type) => ({ value: type.key, label: type.name })),
    priority: PRIORITIES.map((value) => ({ value, label: te(`priority.${value}`) })),
    assigneeId: members,
    sprintId: sprints,
    releaseId: releases,
    componentId: components,
    changedField: [...WATCHABLE_FIELDS.map((value) => ({ value, label: watchedLabels[value] })), ...customFieldOptions],
    commentAuthor: members,
    prDraft: [
      { value: "true", label: t("ruleValueYes") },
      { value: "false", label: t("ruleValueNo") },
    ],
  };
  for (const field of customFields) {
    const key = `custom:${field.key}`;
    if (field.kind === "select") valueOptions[key] = field.options.map((value) => ({ value, label: value }));
    if (field.kind === "user") valueOptions[key] = members;
    if (field.kind === "checkbox") {
      valueOptions[key] = [
        { value: "true", label: t("ruleValueChecked") },
        { value: "false", label: t("ruleValueUnchecked") },
      ];
    }
  }

  return {
    fieldOptions,
    eventFieldOptions,
    valueOptions,
    setFieldOptions: [
      ...shared,
      { value: "title", label: ti("fieldTitle") },
      { value: "description", label: ti("fieldDescription") },
      { value: "startDate", label: ti("fieldStartDate") },
      { value: "estimate", label: ti("fieldEstimate") },
      ...customFieldOptions,
    ],
    targetOptions: [
      { value: "subtasks", label: t("ruleTargetSubtasks") },
      { value: "parent", label: t("ruleTargetParent") },
      { value: "linked", label: t("ruleTargetLinked") },
    ],
    paramOptions: {
      ticketType: valueOptions.type ?? [],
      priority: valueOptions.priority ?? [],
      assigneeId: [{ value: "reporter", label: ti("reporter") }, { value: "assignee", label: ti("fieldAssignee") }, ...assignees],
      to: [
        { value: "reporter", label: ti("reporter") },
        { value: "assignee", label: ti("fieldAssignee") },
        { value: "watchers", label: t("ruleValueWatchers") },
        ...members,
      ],
      subscriptionId: chatChannels,
      source: [
        { value: "trigger", label: t("ruleValueTriggerTicket") },
        { value: "created", label: t("ruleValueCreatedTicket") },
      ],
      relation: LINK_RELATIONS.map(([value, key]) => ({ value, label: t(key) })),
    } satisfies Record<string, BuilderOption[]>,
    actionOptions: AUTOMATION_ACTION_LABELS.map(([value, key]) => ({ value, label: t(key) })),
    actionValueOptions: {
      set_status: statusOptions,
      assign: [{ value: "reporter", label: ti("reporter") }, ...assignees],
      create_from_template: templates,
      add_label: labels,
      remove_label: labels,
    } satisfies Record<string, BuilderOption[]>,
    dateFields: ["dueDate", "startDate", ...customFields.filter((field) => field.kind === "date").map((field) => `custom:${field.key}`)],
    customKinds: Object.fromEntries(customFields.map((field) => [field.key, field.kind])),
  };
}
