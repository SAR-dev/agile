"use client";

import { useTranslations } from "next-intl";
import type * as React from "react";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Priority } from "@/components/ui/ticket-meta";
import { isSubmitEnter } from "@/lib/client/enter-submit";
import { CustomFieldInput } from "./custom-field-input";
import { AssigneePicker, ParentPicker, SprintPicker } from "./pickers/entity-pickers";
import { EstimatePicker } from "./pickers/enum-pickers";
import type { CreateTicketOptionsData } from "./use-create-ticket-options";

export type CreateTicketFieldsProps = {
  id: string;
  workspaceId?: string;
  projectKey: string;
  onKeyChange: (value: string) => void;
  type: string;
  onTypeChange: (value: string) => void;
  types: { key: string; name: string; parentRule?: string }[];
  fields: import("@/lib/projects/fields").ProjectFieldView[];
  customValues: Record<string, unknown>;
  onCustomFieldChange: (fieldId: string, value: unknown) => void;
  title: string;
  onTitleChange: (value: string) => void;
  summaryRef: React.RefObject<HTMLInputElement | null>;
  description: string;
  onDescriptionChange: (value: string) => void;
  errors: Record<string, string>;
  onSubmitEnter: () => void;
  priority: Priority;
  onPriorityChange: (value: Priority) => void;
  priorityLabels: Record<Priority, string>;
  assigneeId: string;
  onAssigneeChange: (value: string) => void;
  sprintId: string;
  onSprintChange: (value: string) => void;
  dueDate: string;
  onDueDateChange: (value: string) => void;
  estimate: number | null;
  onEstimateChange: (value: number | null) => void;
  parentId: string;
  onParentChange: (value: string) => void;
  options: CreateTicketOptionsData;
  /** True while the create request is in flight: the text inputs lock (other controls are disabled by the dialog's fieldset). */
  disabled?: boolean;
};

export function CreateTicketFields(props: CreateTicketFieldsProps) {
  const t = useTranslations("tickets");
  const te = useTranslations("enums");
  const {
    id,
    onKeyChange,
    type,
    onTypeChange,
    types,
    fields,
    customValues,
    onCustomFieldChange,
    title,
    onTitleChange,
    summaryRef,
    description,
    onDescriptionChange,
    errors,
    onSubmitEnter,
    priority,
    onPriorityChange,
    priorityLabels,
    assigneeId,
    onAssigneeChange,
    sprintId,
    onSprintChange,
    dueDate,
    onDueDateChange,
    estimate,
    onEstimateChange,
    parentId,
    onParentChange,
    options,
    disabled,
  } = props;
  const errorId = (name: string) => `${id}-error-${name}`;
  const fieldError = (name: string) =>
    errors[name] && (
      <span id={errorId(name)} className="text-xs text-destructive">
        {errors[name]}
      </span>
    );
  const keyValue = props.projectKey;
  // A parent is asked for only where it matters: subtasks need one, and "Add child" arrives with one set.
  const needsParent = Boolean(parentId) || type === "subtask" || types.some((item) => item.key === type && item.parentRule === "subtask");
  // Optional custom fields are filled in on the ticket page; required ones would block creation.
  const requiredFields = fields.filter((field) => field.required);

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-project`}>{t("project")}</Label>
          {options.projects.length > 0 ? (
            <Select value={keyValue} onValueChange={onKeyChange}>
              <SelectTrigger
                id={`${id}-project`}
                aria-label={t("project")}
                aria-invalid={errors.projectKey ? true : undefined}
                aria-describedby={errors.projectKey ? errorId("projectKey") : undefined}
              >
                <SelectValue placeholder={t("project")} />
              </SelectTrigger>
              <SelectContent>
                {options.projects.map((project) => (
                  <SelectItem key={project.key} value={project.key}>
                    <span className="truncate text-muted-foreground">
                      {project.key}-{project.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              id={`${id}-project`}
              value={keyValue}
              onChange={(event) => onKeyChange(event.target.value.toUpperCase())}
              placeholder={t("projectKeyPlaceholder")}
              aria-label={t("project")}
              aria-invalid={errors.projectKey ? true : undefined}
              aria-describedby={errors.projectKey ? errorId("projectKey") : undefined}
            />
          )}
          {fieldError("projectKey")}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-type`}>{t("type")}</Label>
          <Select value={type} onValueChange={onTypeChange}>
            <SelectTrigger id={`${id}-type`} aria-label={t("type")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(types.length > 0
                ? types
                : [
                    { key: "task", name: te("ticketType.task") },
                    { key: "story", name: te("ticketType.story") },
                    { key: "bug", name: te("ticketType.bug") },
                    { key: "epic", name: te("ticketType.epic") },
                    { key: "subtask", name: te("ticketType.subtask") },
                  ]
              ).map((item) => (
                <SelectItem key={item.key} value={item.key}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="mt-3 grid gap-1.5">
        <Label htmlFor={`${id}-summary`}>{t("summary")}</Label>
        <Input
          id={`${id}-summary`}
          ref={summaryRef}
          disabled={disabled}
          aria-invalid={Boolean(errors.title) || undefined}
          aria-describedby={errors.title ? errorId("title") : undefined}
          placeholder={t("summaryPlaceholder")}
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          onKeyDown={(event) => {
            if (isSubmitEnter(event)) {
              event.preventDefault();
              // Ctrl/Cmd+Enter is also handled on the dialog; stop here so a
              // single shortcut cannot fire two creation requests.
              event.stopPropagation();
              onSubmitEnter();
            }
          }}
        />
        {fieldError("title")}
      </div>

      <div className="mt-3 grid gap-1.5">
        <Label htmlFor={`${id}-description`}>{t("description")}</Label>
        <Textarea
          id={`${id}-description`}
          rows={4}
          maxLength={20000}
          disabled={disabled}
          aria-invalid={Boolean(errors.description) || undefined}
          aria-describedby={errors.description ? errorId("description") : undefined}
          placeholder={t("descriptionPlaceholder")}
          value={description}
          onChange={(event) => onDescriptionChange(event.target.value)}
        />
        {fieldError("description")}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label>{t("assignee")}</Label>
          <AssigneePicker
            id={`${id}-assignee`}
            ariaInvalid={Boolean(errors.assigneeId)}
            ariaDescribedBy={errors.assigneeId ? errorId("assigneeId") : undefined}
            users={options.people}
            currentUserId={options.currentUserId}
            value={assigneeId}
            onValueChange={onAssigneeChange}
            className="w-full border border-border"
          />
          {fieldError("assigneeId")}
        </div>
        <div className="grid gap-1.5">
          <Label>{t("priority")}</Label>
          <Select value={priority} onValueChange={(value) => onPriorityChange(value as Priority)}>
            <SelectTrigger aria-label={t("priority")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["highest", "high", "medium", "low", "lowest"] as Priority[]).map((item) => (
                <SelectItem key={item} value={item}>
                  {priorityLabels[item]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label>{t("sprint")}</Label>
          <SprintPicker sprints={options.sprints} value={sprintId} onValueChange={onSprintChange} className="w-full border border-border" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-due-date`}>{t("dueDate")}</Label>
          <Input
            id={`${id}-due-date`}
            type="date"
            value={dueDate}
            disabled={disabled}
            aria-invalid={Boolean(errors.dueDate) || undefined}
            aria-describedby={errors.dueDate ? errorId("dueDate") : undefined}
            onChange={(event) => onDueDateChange(event.target.value)}
          />
          {fieldError("dueDate")}
        </div>
        <div className="grid gap-1.5">
          <Label>{t("estimatePoints")}</Label>
          <EstimatePicker
            id={`${id}-estimate`}
            value={estimate}
            onValueChange={onEstimateChange}
            className="w-full border border-border"
            ariaInvalid={Boolean(errors.estimate)}
            ariaDescribedBy={errors.estimate ? errorId("estimate") : undefined}
          />
          {fieldError("estimate")}
        </div>
        {needsParent ? (
          <div className="grid gap-1.5">
            <Label>{t("parent")}</Label>
            <ParentPicker
              id={`${id}-parent`}
              ariaInvalid={Boolean(errors.parentId)}
              ariaDescribedBy={errors.parentId ? errorId("parentId") : undefined}
              parents={options.parents}
              value={parentId}
              onValueChange={onParentChange}
              className="w-full border border-border"
            />
            {fieldError("parentId")}
          </div>
        ) : null}
      </div>

      {requiredFields.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 gap-3">
          {requiredFields.map((field) => (
            <div key={field.id} className="grid gap-1.5">
              <Label>{field.label} *</Label>
              <CustomFieldInput
                id={`${id}-custom-${field.id}`}
                ariaInvalid={Boolean(errors[field.key])}
                ariaDescribedBy={errors[field.key] ? errorId(field.key) : undefined}
                field={field}
                value={customValues[field.id]}
                people={options.people}
                onChange={(value) => onCustomFieldChange(field.id, value)}
              />
              {fieldError(field.key)}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
