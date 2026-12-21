"use client";

import * as React from "react";
import type { Priority } from "@/components/ui/issue-meta";
import { readDraft, writeDraft } from "./create-issue-draft";

export function useCreateIssueForm({
  open,
  onOpenChange,
  workspaceId,
  key,
  defaultType,
  defaultSprintId,
  defaultParentId,
  defaultStatus,
  defaultTitle,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  workspaceId?: string;
  key: string;
  defaultType?: string;
  defaultSprintId?: string;
  defaultParentId?: string;
  defaultStatus?: string;
  /** A title typed elsewhere (the inline composer) wins over the saved draft's title. */
  defaultTitle?: string;
}) {
  const createdRef = React.useRef(false);
  const [internalOpen, setInternalOpen] = React.useState(false);
  const isOpen = open ?? internalOpen;
  const [type, setType] = React.useState<string>(defaultType ?? "task");
  const [priority, setPriority] = React.useState<Priority>("medium");
  const [title, setTitle] = React.useState("");
  const [assigneeId, setAssigneeId] = React.useState("");
  const [sprintId, setSprintId] = React.useState(defaultSprintId ?? "");
  const [parentId, setParentId] = React.useState("");
  const [labelIds, setLabelIds] = React.useState<string[]>([]);
  const [status, setStatus] = React.useState<string>(defaultStatus ?? "");
  const [startDate, setStartDate] = React.useState("");
  const [dueDate, setDueDate] = React.useState("");
  const [releaseId, setReleaseId] = React.useState("");
  const [componentId, setComponentId] = React.useState("");
  const [watcherIds, setWatcherIds] = React.useState<string[]>([]);
  const [estimate, setEstimate] = React.useState<number | null>(null);
  const [customFields, setCustomFields] = React.useState<Record<string, unknown>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState("");

  // Drafts are per project: opening the dialog restores what was typed, changing
  // project swaps to that project's draft, creating clears it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the per-call-site defaults are stable and must not re-run this
  React.useEffect(() => {
    if (!isOpen || !workspaceId || !key) return;
    const draft = readDraft(workspaceId, key);
    setTitle(defaultTitle || draft.title);
    setType(defaultType ?? draft.type);
    setPriority(draft.priority);
    setAssigneeId(draft.assigneeId);
    setSprintId(defaultSprintId ?? draft.sprintId);
    setParentId(defaultParentId ?? draft.parentId);
    setLabelIds(draft.labelIds);
    setStatus(defaultStatus ?? draft.status);
    setStartDate(draft.startDate);
    setDueDate(draft.dueDate);
    setReleaseId(draft.releaseId);
    setComponentId(draft.componentId);
    setWatcherIds(draft.watcherIds);
    setEstimate(draft.estimate);
    setCustomFields(draft.customFields ?? {});
    setErrors({});
    setFormError("");
  }, [isOpen, workspaceId, key]);

  const hasContent = Boolean(title.trim());

  // Write the draft shortly after each change too, so a reload with the dialog still
  // open does not lose it. An empty form is never written, and closing still saves.
  React.useEffect(() => {
    if (!isOpen || !workspaceId || !key || createdRef.current || !hasContent) return;
    const timer = window.setTimeout(() => {
      writeDraft(workspaceId, key, {
        title,
        type,
        priority,
        assigneeId,
        sprintId,
        parentId,
        labelIds,
        estimate,
        customFields,
        status,
        startDate,
        dueDate,
        releaseId,
        componentId,
        watcherIds,
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    workspaceId,
    key,
    hasContent,
    title,
    type,
    priority,
    assigneeId,
    sprintId,
    parentId,
    labelIds,
    estimate,
    customFields,
    status,
    startDate,
    dueDate,
    releaseId,
    componentId,
    watcherIds,
  ]);

  const changeOpen = (next: boolean) => {
    if (!next && !createdRef.current && workspaceId && key && hasContent) {
      writeDraft(workspaceId, key, {
        title,
        type,
        priority,
        assigneeId,
        sprintId,
        parentId,
        labelIds,
        estimate,
        customFields,
        status,
        startDate,
        dueDate,
        releaseId,
        componentId,
        watcherIds,
      });
    }
    if (!next) createdRef.current = false;
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const reset = () => {
    setTitle("");
    setErrors({});
    setFormError("");
    setEstimate(null);
    setAssigneeId("");
    setSprintId(defaultSprintId ?? "");
    setParentId("");
    setLabelIds([]);
    setStatus(defaultStatus ?? "");
    setStartDate("");
    setDueDate("");
    setReleaseId("");
    setComponentId("");
    setWatcherIds([]);
    setType(defaultType ?? "task");
    setPriority("medium");
    setCustomFields({});
  };
  return {
    isOpen,
    changeOpen,
    reset,
    createdRef,
    hasContent,
    type,
    setType,
    priority,
    setPriority,
    title,
    setTitle,
    assigneeId,
    setAssigneeId,
    sprintId,
    setSprintId,
    parentId,
    setParentId,
    labelIds,
    setLabelIds,
    status,
    setStatus,
    startDate,
    setStartDate,
    dueDate,
    setDueDate,
    releaseId,
    setReleaseId,
    componentId,
    setComponentId,
    watcherIds,
    setWatcherIds,
    estimate,
    setEstimate,
    customFields,
    setCustomFields,
    errors,
    setErrors,
    formError,
    setFormError,
  };
}
