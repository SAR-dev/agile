"use client";

import * as React from "react";
import type { Priority } from "@/components/ui/ticket-meta";
import { readDraft, writeDraft } from "./create-ticket-draft";

export function useCreateTicketForm({
  open,
  onOpenChange,
  workspaceId,
  key,
  defaultType,
  defaultSprintId,
  defaultParentId,
  defaultTitle,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  workspaceId?: string;
  key: string;
  defaultType?: string;
  defaultSprintId?: string;
  defaultParentId?: string;
  /** A title typed elsewhere (the inline composer) wins over the saved draft's title. */
  defaultTitle?: string;
}) {
  const createdRef = React.useRef(false);
  const [internalOpen, setInternalOpen] = React.useState(false);
  const isOpen = open ?? internalOpen;
  const [type, setType] = React.useState<string>(defaultType ?? "task");
  const [priority, setPriority] = React.useState<Priority>("medium");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [assigneeId, setAssigneeId] = React.useState("");
  const [sprintId, setSprintId] = React.useState(defaultSprintId ?? "");
  const [parentId, setParentId] = React.useState("");
  const [dueDate, setDueDate] = React.useState("");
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
    setDescription(draft.description);
    setType(defaultType ?? draft.type);
    setPriority(draft.priority);
    setAssigneeId(draft.assigneeId);
    setSprintId(defaultSprintId ?? draft.sprintId);
    setParentId(defaultParentId ?? draft.parentId);
    setDueDate(draft.dueDate);
    setEstimate(draft.estimate ?? null);
    setCustomFields(draft.customFields ?? {});
    setErrors({});
    setFormError("");
  }, [isOpen, workspaceId, key]);

  const hasContent = Boolean(title.trim() || description.trim());

  // Write the draft shortly after each change too, so a reload with the dialog still
  // open does not lose it. An empty form is never written, and closing still saves.
  React.useEffect(() => {
    if (!isOpen || !workspaceId || !key || createdRef.current || !hasContent) return;
    const timer = window.setTimeout(() => {
      writeDraft(workspaceId, key, {
        title,
        description,
        type,
        priority,
        assigneeId,
        sprintId,
        parentId,
        customFields,
        dueDate,
        estimate,
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    workspaceId,
    key,
    hasContent,
    title,
    description,
    type,
    priority,
    assigneeId,
    sprintId,
    parentId,
    customFields,
    dueDate,
    estimate,
  ]);

  const changeOpen = (next: boolean) => {
    if (!next && !createdRef.current && workspaceId && key && hasContent) {
      writeDraft(workspaceId, key, {
        title,
        description,
        type,
        priority,
        assigneeId,
        sprintId,
        parentId,
        customFields,
        dueDate,
        estimate,
      });
    }
    if (!next) createdRef.current = false;
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const reset = () => {
    setTitle("");
    setDescription("");
    setErrors({});
    setFormError("");
    setAssigneeId("");
    setSprintId(defaultSprintId ?? "");
    setParentId("");
    setDueDate("");
    setEstimate(null);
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
    description,
    setDescription,
    assigneeId,
    setAssigneeId,
    sprintId,
    setSprintId,
    parentId,
    setParentId,
    dueDate,
    setDueDate,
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
