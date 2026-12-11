"use client";

import * as React from "react";
import type { Priority } from "@/components/ui/issue-meta";
import { isEmptyDescription } from "@/lib/issues/description";
import { readDraft, writeDraft } from "./create-issue-draft";

export function useCreateIssueForm({
  open,
  onOpenChange,
  workspaceId,
  key,
  defaultType,
  defaultSprintId,
  defaultParentId,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  workspaceId?: string;
  key: string;
  defaultType?: string;
  defaultSprintId?: string;
  defaultParentId?: string;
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
  const [estimate, setEstimate] = React.useState<number | null>(null);
  const [customFields, setCustomFields] = React.useState<Record<string, unknown>>({});
  // The live document, updated on every keystroke (for the draft). Kept apart from the
  // editor's seed so typing never feeds back into `setContent`.
  const [descriptionJson, setDescriptionJson] = React.useState<Record<string, unknown> | null>(null);
  // What the editor is (re)loaded with: a restored draft, or nothing.
  const [descriptionSeed, setDescriptionSeed] = React.useState<Record<string, unknown> | null>(null);
  const [staged, setStaged] = React.useState<{ id: number; file: File }[]>([]);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState("");

  // Drafts are per project: opening the dialog restores what was typed, changing
  // project swaps to that project's draft, creating clears it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the per-call-site defaults are stable and must not re-run this
  React.useEffect(() => {
    if (!isOpen || !workspaceId || !key) return;
    const draft = readDraft(workspaceId, key);
    setTitle(draft.title);
    setDescriptionJson(draft.descriptionJson);
    setDescriptionSeed(draft.descriptionJson);
    setType(defaultType ?? draft.type);
    setPriority(draft.priority);
    setAssigneeId(draft.assigneeId);
    setSprintId(defaultSprintId ?? draft.sprintId);
    setParentId(defaultParentId ?? draft.parentId);
    setLabelIds(draft.labelIds);
    setEstimate(draft.estimate);
    setCustomFields(draft.customFields ?? {});
    setErrors({});
    setFormError("");
    setStaged([]);
  }, [isOpen, workspaceId, key]);

  const hasContent = Boolean(title.trim()) || !isEmptyDescription(descriptionJson);

  // Write the draft shortly after each change too, so a reload with the dialog still
  // open does not lose it. An empty form is never written, and closing still saves.
  React.useEffect(() => {
    if (!isOpen || !workspaceId || !key || createdRef.current || !hasContent) return;
    const timer = window.setTimeout(() => {
      writeDraft(workspaceId, key, {
        title,
        descriptionJson: isEmptyDescription(descriptionJson) ? null : descriptionJson,
        type,
        priority,
        assigneeId,
        sprintId,
        parentId,
        labelIds,
        estimate,
        customFields,
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    workspaceId,
    key,
    hasContent,
    title,
    descriptionJson,
    type,
    priority,
    assigneeId,
    sprintId,
    parentId,
    labelIds,
    estimate,
    customFields,
  ]);

  const changeOpen = (next: boolean) => {
    if (!next && !createdRef.current && workspaceId && key && hasContent) {
      writeDraft(workspaceId, key, {
        title,
        descriptionJson: isEmptyDescription(descriptionJson) ? null : descriptionJson,
        type,
        priority,
        assigneeId,
        sprintId,
        parentId,
        labelIds,
        estimate,
        customFields,
      });
    }
    if (!next) createdRef.current = false;
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const reset = () => {
    setTitle("");
    setDescriptionJson(null);
    setDescriptionSeed(null);
    setErrors({});
    setFormError("");
    setEstimate(null);
    setAssigneeId("");
    setSprintId(defaultSprintId ?? "");
    setParentId("");
    setLabelIds([]);
    setType(defaultType ?? "task");
    setPriority("medium");
    setCustomFields({});
    setStaged([]);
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
    estimate,
    setEstimate,
    customFields,
    setCustomFields,
    descriptionJson,
    setDescriptionJson,
    descriptionSeed,
    setDescriptionSeed,
    staged,
    setStaged,
    errors,
    setErrors,
    formError,
    setFormError,
  };
}
