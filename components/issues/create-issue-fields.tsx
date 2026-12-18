"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { searchLinkableIssuesAction } from "@/app/actions/issues";
import { fetchLinkEmbedAction } from "@/app/actions/wiki-pages";
import { Input } from "@/components/ui/input";
import type { Priority } from "@/components/ui/issue-meta";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { IssueChipData } from "@/components/wiki/editor/issue-node";
import { chipStatusFromCategory } from "@/components/wiki/editor/issue-node-base";
import { useMemberSearch } from "@/components/wiki/editor/use-member-search";
import { namedCopy, screenshotFileName } from "@/lib/attachments/upload-client";
import { CustomFieldInput } from "./custom-field-input";
import { AssigneePicker, ParentPicker, SprintPicker } from "./pickers/entity-pickers";
import { EstimatePicker } from "./pickers/enum-pickers";
import { LabelsPicker } from "./pickers/labels-picker";
import type { CreateIssueOptionsData } from "./use-create-issue-options";

function EditorLoading() {
  const t = useTranslations("editor");
  return <div className="min-h-24 rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground">{t("loading")}</div>;
}

const DescriptionEditor = dynamic(() => import("@/components/wiki/editor-shell").then((module) => module.EditorShell), {
  ssr: false,
  loading: () => <EditorLoading />,
});

export type CreateIssueFieldsProps = {
  id: string;
  workspaceId?: string;
  projectKey: string;
  onKeyChange: (value: string) => void;
  type: string;
  onTypeChange: (value: string) => void;
  types: { key: string; name: string }[];
  fields: import("@/lib/projects/fields").ProjectFieldView[];
  customValues: Record<string, unknown>;
  onCustomFieldChange: (fieldId: string, value: unknown) => void;
  title: string;
  onTitleChange: (value: string) => void;
  summaryRef: React.RefObject<HTMLInputElement | null>;
  errors: Record<string, string>;
  descriptionSeed: Record<string, unknown> | null;
  editorRef: React.RefObject<{ getJSON: () => Record<string, unknown>; getText: () => string } | null>;
  onDescriptionChange: () => void;
  onAddFiles: (files: File[]) => void;
  onSubmitEnter: () => void;
  priority: Priority;
  onPriorityChange: (value: Priority) => void;
  priorityLabels: Record<Priority, string>;
  assigneeId: string;
  onAssigneeChange: (value: string) => void;
  sprintId: string;
  onSprintChange: (value: string) => void;
  estimate: number | null;
  onEstimateChange: (value: number | null) => void;
  labelIds: string[];
  onLabelIdsChange: (value: string[]) => void;
  parentId: string;
  onParentChange: (value: string) => void;
  options: CreateIssueOptionsData;
  /** Wave 0 extension (A4): status at creation. Rendered only when statuses are supplied. */
  status?: string;
  onStatusChange?: (value: string) => void;
  statuses?: { key: string; name: string }[];
  /** Wave 0 extension (A4): due date at creation. ISO date string (yyyy-mm-dd). */
  dueDate?: string;
  onDueDateChange?: (value: string) => void;
  /** Wave 0 extension (A4): release at creation. Rendered only when releases are supplied. */
  releaseId?: string;
  onReleaseChange?: (value: string) => void;
  releases?: { key: string; name: string }[];
  /** Wave 0 extension (A4): component at creation. Rendered only when components are supplied. */
  componentId?: string;
  onComponentChange?: (value: string) => void;
  components?: { key: string; name: string }[];
  /** Wave 0 extension (A4): watchers at creation. Rendered only when watcher options are supplied. */
  watcherIds?: string[];
  onWatcherIdsChange?: (value: string[]) => void;
  watcherOptions?: { id: string; name: string }[];
  /** True while the create request is in flight: summary and editor lock (other controls are disabled by the dialog's fieldset). */
  disabled?: boolean;
};

/** Wave 0 extension fields for the create dialog (A4): status, due date, release, component, watchers. */
export function CreateIssueExtraFields(props: {
  id: string;
  status?: string;
  onStatusChange?: (value: string) => void;
  statuses?: { key: string; name: string }[];
  dueDate?: string;
  onDueDateChange?: (value: string) => void;
  releaseId?: string;
  onReleaseChange?: (value: string) => void;
  releases?: { key: string; name: string }[];
  componentId?: string;
  onComponentChange?: (value: string) => void;
  components?: { key: string; name: string }[];
  watcherIds?: string[];
  onWatcherIdsChange?: (value: string[]) => void;
  watcherOptions?: { id: string; name: string }[];
  disabled?: boolean;
}) {
  const t = useTranslations("sharedUi.createFields");
  const { id } = props;
  const hasStatus = Boolean(props.statuses?.length && props.onStatusChange);
  const hasDue = Boolean(props.onDueDateChange);
  const hasRelease = Boolean(props.releases?.length && props.onReleaseChange);
  const hasComponent = Boolean(props.components?.length && props.onComponentChange);
  const hasWatchers = Boolean(props.watcherOptions?.length && props.onWatcherIdsChange);
  if (!hasStatus && !hasDue && !hasRelease && !hasComponent && !hasWatchers) return null;

  const namedSelect = (
    fieldId: string,
    label: string,
    value: string | undefined,
    options: { key: string; name: string }[],
    onChange: ((value: string) => void) | undefined,
  ) => (
    <div className="grid gap-1.5" key={fieldId}>
      <Label htmlFor={`${id}-${fieldId}`}>{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={props.disabled}>
        <SelectTrigger id={`${id}-${fieldId}`} aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.key} value={option.key}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div data-slot="create-issue-extra-fields" className="mt-3 grid grid-cols-2 gap-3">
      {hasStatus ? namedSelect("status", t("status"), props.status, props.statuses ?? [], props.onStatusChange) : null}
      {hasDue ? (
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-due-date`}>{t("dueDate")}</Label>
          <Input
            id={`${id}-due-date`}
            type="date"
            value={props.dueDate ?? ""}
            disabled={props.disabled}
            onChange={(event) => props.onDueDateChange?.(event.target.value)}
          />
        </div>
      ) : null}
      {hasRelease ? namedSelect("release", t("release"), props.releaseId, props.releases ?? [], props.onReleaseChange) : null}
      {hasComponent ? namedSelect("component", t("component"), props.componentId, props.components ?? [], props.onComponentChange) : null}
      {hasWatchers ? (
        <div className="grid gap-1.5">
          <Label>{t("watchers")}</Label>
          <MultiSelect
            options={(props.watcherOptions ?? []).map((person) => ({ value: person.id, label: person.name }))}
            values={props.watcherIds ?? []}
            onValuesChange={(values) => props.onWatcherIdsChange?.(values)}
            placeholder={t("watchers")}
          />
        </div>
      ) : null}
    </div>
  );
}

export function CreateIssueFields(props: CreateIssueFieldsProps) {
  const searchMembers = useMemberSearch(props.workspaceId ?? "");
  const searchIssues = async (query: string): Promise<IssueChipData[]> => {
    if (!props.workspaceId) return [];
    const result = await searchLinkableIssuesAction({ workspaceId: props.workspaceId, query });
    if (!result.ok) return [];
    return result.data.map((issue) => ({
      projectKey: issue.projectKey,
      number: issue.number,
      title: issue.title,
      status: chipStatusFromCategory(issue.category),
    }));
  };
  const t = useTranslations("issues");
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
    errors,
    descriptionSeed,
    editorRef,
    onDescriptionChange,
    onAddFiles,
    onSubmitEnter,
    priority,
    onPriorityChange,
    priorityLabels,
    assigneeId,
    onAssigneeChange,
    sprintId,
    onSprintChange,
    estimate,
    onEstimateChange,
    labelIds,
    onLabelIdsChange,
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
                      [{project.key}] {project.name}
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
                    { key: "task", name: te("issueType.task") },
                    { key: "story", name: te("issueType.story") },
                    { key: "bug", name: te("issueType.bug") },
                    { key: "epic", name: te("issueType.epic") },
                    { key: "subtask", name: te("issueType.subtask") },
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
            if (event.key === "Enter") {
              event.preventDefault();
              onSubmitEnter();
            }
          }}
        />
        {fieldError("title")}
      </div>

      <div className="mt-3 grid gap-1.5">
        <Label htmlFor={`${id}-description`}>{t("description")}</Label>
        <DescriptionEditor
          editable={!disabled}
          content={descriptionSeed ?? undefined}
          placeholder={t("descriptionPlaceholder")}
          onReady={(editor) => {
            editorRef.current = editor;
          }}
          onChange={onDescriptionChange}
          onSearchMembers={props.workspaceId ? searchMembers : undefined}
          onSearchIssues={props.workspaceId ? searchIssues : undefined}
          onFetchLinkEmbed={async (url) => {
            const result = await fetchLinkEmbedAction({ url });
            return result.ok ? result.data : null;
          }}
          onUploadImage={async (file) => {
            // No issue yet to upload to: the image becomes a staged attachment.
            onAddFiles([namedCopy(file, screenshotFileName(new Date()))]);
            return null;
          }}
        />
        <p className="text-[11px] text-muted-foreground">{t("imagesAttachedNotInline")}</p>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label>{t("assignee")}</Label>
          <AssigneePicker
            id={`${id}-assignee`}
            ariaInvalid={Boolean(errors.assigneeId)}
            ariaDescribedBy={errors.assigneeId ? errorId("assigneeId") : undefined}
            users={options.people}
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
          <Label>{t("estimate")}</Label>
          <EstimatePicker value={estimate} onValueChange={onEstimateChange} className="w-full border border-border" />
        </div>
        <div className="grid gap-1.5">
          <Label>{t("labelsField")}</Label>
          <LabelsPicker labels={options.labels} value={labelIds} onValueChange={onLabelIdsChange} className="w-full border border-border" />
        </div>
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
      </div>

      <CreateIssueExtraFields
        id={id}
        status={props.status}
        onStatusChange={props.onStatusChange}
        statuses={props.statuses}
        dueDate={props.dueDate}
        onDueDateChange={props.onDueDateChange}
        releaseId={props.releaseId}
        onReleaseChange={props.onReleaseChange}
        releases={props.releases}
        componentId={props.componentId}
        onComponentChange={props.onComponentChange}
        components={props.components}
        watcherIds={props.watcherIds}
        onWatcherIdsChange={props.onWatcherIdsChange}
        watcherOptions={props.watcherOptions}
        disabled={disabled}
      />

      {fields.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 gap-3">
          {fields.map((field) => (
            <div key={field.id} className="grid gap-1.5">
              <Label>
                {field.label}
                {field.required ? " *" : ""}
              </Label>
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
