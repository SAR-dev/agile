"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createIssueAction } from "@/app/actions/issues";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Priority } from "@/components/ui/issue-meta";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useValidateFile } from "@/components/uploads/upload-queue";
import type { ActionResult } from "@/lib/action-result";
import { uploadIssueFile } from "@/lib/attachments/upload-client";
import { plainEditorJson as toPlainEditorJson } from "@/lib/editor/plain-json";
import { cn, formatIssueKey } from "@/lib/utils";
import { clearDraft, type NewIssueDraft } from "./create-issue-draft";
import { CreateIssueFields } from "./create-issue-fields";
import { CreateIssueStagedFiles } from "./create-issue-staged-files";
import { useIssueRefresh } from "./issue-refresh";
import type { IssuePerson, LabelOption, ParentOption, SprintOption } from "./pickers/types";
import { useCreateIssueForm } from "./use-create-issue-form";
import { useCreateIssueOptions } from "./use-create-issue-options";
import { useIssueCreatedToast } from "./use-issue-created-toast";

type CreateIssueDialogProps = {
  trigger?: React.ReactNode;
  children?: React.ReactNode;
  onCreate?: (draft: NewIssueDraft) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  workspaceId?: string;
  projectKey?: string;
  projects?: { key: string; name: string }[];
  people?: IssuePerson[];
  sprints?: SprintOption[];
  labels?: LabelOption[];
  parents?: ParentOption[];
  types?: import("@/lib/workspaces/issue-types").IssueTypeView[];
  fields?: import("@/lib/projects/fields").ProjectFieldView[];
  /** Board column "Create" starts the issue in that column's status. */
  defaultStatus?: string;
  /** Backlog section "Create" starts the issue in that sprint. */
  defaultSprintId?: string;
  /** The epics page creates epics and nothing else. */
  defaultType?: string;
  /** "Add child" opens the dialog already parented to this issue. */
  defaultParentId?: string;
  /** The inline composer's "More options" opens the dialog with the title already typed there. */
  defaultTitle?: string;
  className?: string;
};

function CreateIssueDialog({
  trigger,
  children,
  onCreate,
  open,
  onOpenChange,
  workspaceId,
  projectKey,
  projects = [],
  people = [],
  sprints = [],
  labels = [],
  parents = [],
  types = [],
  fields = [],
  defaultStatus,
  defaultSprintId,
  defaultType,
  defaultParentId,
  defaultTitle,
  className,
}: CreateIssueDialogProps) {
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const terr = useTranslations("errors");
  const validateFile = useValidateFile();
  const priorityLabels: Record<Priority, string> = {
    highest: te("priority.highest"),
    high: te("priority.high"),
    medium: te("priority.medium"),
    low: te("priority.low"),
    lowest: te("priority.lowest"),
  };
  const showCreated = useIssueCreatedToast();
  const refresh = useIssueRefresh();
  const id = React.useId();
  const summaryRef = React.useRef<HTMLInputElement>(null);
  const editorRef = React.useRef<{ getJSON: () => Record<string, unknown>; getText: () => string } | null>(null);
  const stagedSeq = React.useRef(0);
  const [busy, setBusy] = React.useState(false);
  const [key, setKey] = React.useState(projectKey ?? "");
  const form = useCreateIssueForm({
    open,
    onOpenChange,
    workspaceId,
    key,
    defaultType,
    defaultSprintId,
    defaultParentId,
    defaultStatus,
    defaultTitle,
  });
  const {
    isOpen,
    changeOpen,
    reset,
    createdRef,
    type,
    priority,
    title,
    assigneeId,
    sprintId,
    parentId,
    labelIds,
    status,
    startDate,
    setStartDate,
    dueDate,
    releaseId,
    componentId,
    watcherIds,
    estimate,
    customFields,
    descriptionJson,
    descriptionSeed,
    staged,
    setStaged,
    setErrors,
    setFormError,
    errors,
    formError,
  } = form;
  const options = useCreateIssueOptions({
    isOpen,
    workspaceId,
    projectKey,
    key,
    setKey,
    initial: { projects, statuses: [], releases: [], components: [], people, sprints, labels, parents, types, fields, templates: [] },
  });

  // Issue templates (B3): picking one prefills type+title here; the rest
  // (description, checklist, fields, subtasks) merges server-side so the
  // dialog stays the single form. The per-type default applies itself until
  // the user picks manually.
  const NO_TEMPLATE = "__none__";
  const [templateId, setTemplateId] = React.useState(NO_TEMPLATE);
  const templateTouched = React.useRef(false);
  /** Id of a per-type default that applied itself, so it can be dropped again when the type changes. */
  const templateAuto = React.useRef<string | null>(null);
  const applyTemplate = React.useCallback(
    (nextTemplateId: string) => {
      setTemplateId(nextTemplateId);
      const picked = options.templates.find((template) => template.id === nextTemplateId);
      if (!picked) return;
      form.setType(picked.typeKey);
      if (picked.title) form.setTitle(picked.title);
    },
    [options.templates, form],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset whenever the dialog (re)opens or the project changes
  React.useEffect(() => {
    templateTouched.current = false;
    templateAuto.current = null;
    setTemplateId(NO_TEMPLATE);
  }, [isOpen, key]);
  React.useEffect(() => {
    if (!isOpen || templateTouched.current) return;
    const fallback = options.templates.find((template) => template.isDefault && template.typeKey === type);
    if (fallback) {
      if (fallback.id !== templateId) {
        templateAuto.current = fallback.id;
        applyTemplate(fallback.id);
      }
    } else if (templateAuto.current !== null && templateAuto.current === templateId) {
      // The type changed to one without a default: an auto-applied template of
      // the previous type must not keep merging its checklist/subtasks in.
      templateAuto.current = null;
      setTemplateId(NO_TEMPLATE);
    }
  }, [isOpen, options.templates, type, templateId, applyTemplate]);

  React.useEffect(() => {
    if (!isOpen) setStartDate("");
  }, [isOpen, setStartDate]);

  // Default the status picker to the first workspace status once options load
  // (board-column creation already presets it via defaultStatus).
  React.useEffect(() => {
    if (isOpen && !status && options.statuses[0]) form.setStatus(options.statuses[0].key);
  }, [isOpen, status, options.statuses, form]);

  /** Keeps every valid file and names the ones that were turned away. */
  const addFiles = (picked: File[]) => {
    const valid: File[] = [];
    const problems: string[] = [];
    for (const file of picked) {
      const problem = validateFile(file);
      if (problem) problems.push(problem);
      else valid.push(file);
    }
    if (problems.length > 0) {
      toast.error(problems.length === 1 ? (problems[0] ?? t("fileNotAdded")) : t("notAdded", { problems: problems.join("; ") }));
    }
    if (valid.length === 0) return;
    setStaged((current) => [
      ...current,
      ...valid.map((file) => {
        stagedSeq.current += 1;
        return { id: stagedSeq.current, file };
      }),
    ]);
  };

  /** Files are held here until the issue exists, then uploaded; a failure keeps the issue. */
  const uploadStaged = async (issueId: string, files: File[]) => {
    const failed: File[] = [];
    for (const file of files) {
      try {
        await uploadIssueFile(issueId, file);
      } catch {
        failed.push(file);
      }
    }
    if (failed.length > 0) {
      toast.error(t("filesNotUploaded", { failed: failed.length, total: files.length }), {
        action: {
          label: t("retry"),
          onClick: () => void uploadStaged(issueId, failed),
        },
      });
    }
  };

  // ProseMirror `attrs` are null-prototype objects, which the server-action
  // encoder replaces with "$T" — normalise through JSON before they cross the
  // action boundary (same as the issue view's save).
  const plainEditorJson = (): Record<string, unknown> | null => (editorRef.current ? toPlainEditorJson(editorRef.current) : null);

  const create = async () => {
    if (busy) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setErrors({ title: t("summaryRequired") });
      summaryRef.current?.focus();
      return;
    }
    if (startDate && dueDate && startDate > dueDate) {
      setFormError(t("startAfterDue"));
      return;
    }
    const json = plainEditorJson() ?? descriptionJson;
    const draft: NewIssueDraft = {
      projectKey: key,
      type,
      priority,
      title: trimmed,
      description: editorRef.current?.getText().trim() ?? "",
      assigneeId: assigneeId || null,
      sprintId: sprintId || null,
      parentId: parentId || null,
      labelIds,
      estimate,
      customFields,
      status: status || null,
      dueDate: dueDate || null,
      releaseId: releaseId || null,
      componentId: componentId || null,
      watcherIds,
    };
    if (!workspaceId || !key) {
      onCreate?.(draft);
      reset();
      changeOpen(false);
      return;
    }
    setBusy(true);
    setErrors({});
    setFormError("");
    try {
      const result: ActionResult<{ id: string; projectKey: string; number: number }> = await createIssueAction({
        workspaceId,
        projectKey: key,
        title: draft.title,
        type,
        priority,
        status: status || defaultStatus,
        startDate: startDate || null,
        dueDate: dueDate || null,
        releaseId: releaseId || null,
        componentId: componentId || null,
        ...(watcherIds.length > 0 ? { watcherIds } : {}),
        assigneeId: draft.assigneeId,
        // Omit an unset sprint for children so the service can inherit the
        // parent's sprint; sending null explicitly would clear it.
        ...(draft.parentId && !draft.sprintId ? {} : { sprintId: draft.sprintId }),
        parentId: draft.parentId,
        labelIds,
        description: draft.description,
        descriptionJson: json ?? null,
        ...(estimate === null ? {} : { estimate }),
        ...(Object.keys(customFields).length > 0 ? { customFields } : {}),
        ...(templateId !== NO_TEMPLATE ? { templateId } : {}),
      });
      if (!result.ok) {
        setErrors(result.error.fields ?? {});
        setFormError(result.error.message);
        // Focus the first invalid field once it re-renders enabled (summary
        // ref covers title errors; aria-invalid covers the rest).
        setTimeout(() => {
          const invalid = document.querySelector('[data-slot="create-issue-dialog"] [aria-invalid="true"]');
          if (invalid instanceof HTMLElement) invalid.focus();
          else summaryRef.current?.focus();
        }, 0);
        return;
      }
      const createdKey = formatIssueKey(result.data.projectKey, result.data.number);
      // Finish staged uploads before offering the link to the new issue: navigating
      // away mid-upload would abort the pending files and leave the issue incomplete.
      if (staged.length > 0)
        await uploadStaged(
          result.data.id,
          staged.map((entry) => entry.file),
        );
      if (workspaceId && key) clearDraft(workspaceId, key);
      createdRef.current = true;
      onCreate?.(draft);
      reset();
      changeOpen(false);
      refresh();
      showCreated(createdKey);
    } catch {
      setFormError(terr("unexpected"));
      summaryRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const activeProject = options.projects.find((project) => project.key === key);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next && busy) return;
        changeOpen(next);
      }}
    >
      {trigger || children ? <DialogTrigger asChild>{trigger ?? children}</DialogTrigger> : null}
      <DialogContent
        data-slot="create-issue-dialog"
        // The issue does not exist yet, so dropped and pasted files are staged and
        // uploaded after it is created. A child that already took the event (the
        // editor claiming a pasted image) has called preventDefault.
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("Files")) event.preventDefault();
        }}
        onDrop={(event) => {
          if (busy || event.defaultPrevented || event.dataTransfer.files.length === 0) return;
          event.preventDefault();
          addFiles(Array.from(event.dataTransfer.files));
        }}
        onPaste={(event) => {
          if (busy || event.defaultPrevented || event.clipboardData.files.length === 0) return;
          event.preventDefault();
          addFiles(Array.from(event.clipboardData.files));
        }}
        onOpenAutoFocus={(event) => {
          // Summary is the one field every issue needs; start there, not on Project.
          event.preventDefault();
          summaryRef.current?.focus();
        }}
        className={cn(
          "flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl",
          "max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:max-h-[92dvh] max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-xl",
          className,
        )}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void create();
          }
        }}
      >
        <DialogHeader className="shrink-0 px-5 pt-5 pb-3">
          <DialogTitle>{t("newIssueIn", { project: activeProject ? activeProject.key : "…" })}</DialogTitle>
          <DialogDescription>{t("newIssueHint")}</DialogDescription>
        </DialogHeader>

        {/* The scroller is a plain block. A <fieldset> must not sit between it and the dialog: it does not hand a
            bounded height to its content, so the form grew past the dialog, was clipped and never scrolled. */}
        <div data-slot="create-issue-dialog-body" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
          <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
            {options.templates.length > 0 ? (
              <div className="mb-3 grid gap-1.5">
                <Label htmlFor={`${id}-template`}>{t("useTemplate")}</Label>
                <Select
                  value={templateId}
                  onValueChange={(value) => {
                    templateTouched.current = true;
                    applyTemplate(value);
                  }}
                >
                  <SelectTrigger id={`${id}-template`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_TEMPLATE}>{t("noTemplate")}</SelectItem>
                    {options.templates.map((template) => (
                      <SelectItem key={template.id} value={template.id}>
                        {template.name}
                        {template.isDefault ? ` (${t("templateDefault")})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <CreateIssueFields
              id={id}
              workspaceId={workspaceId}
              projectKey={key}
              onKeyChange={setKey}
              type={type}
              onTypeChange={form.setType}
              types={options.types}
              fields={options.fields}
              customValues={customFields}
              onCustomFieldChange={(fieldId, value) => form.setCustomFields((prev) => ({ ...prev, [fieldId]: value }))}
              title={title}
              onTitleChange={form.setTitle}
              summaryRef={summaryRef}
              errors={errors}
              descriptionSeed={descriptionSeed}
              editorRef={editorRef}
              onDescriptionChange={() => form.setDescriptionJson(plainEditorJson())}
              onAddFiles={addFiles}
              onSubmitEnter={() => void create()}
              priority={priority}
              onPriorityChange={form.setPriority}
              priorityLabels={priorityLabels}
              assigneeId={assigneeId}
              onAssigneeChange={form.setAssigneeId}
              sprintId={sprintId}
              onSprintChange={form.setSprintId}
              estimate={estimate}
              onEstimateChange={form.setEstimate}
              labelIds={labelIds}
              onLabelIdsChange={form.setLabelIds}
              parentId={parentId}
              onParentChange={form.setParentId}
              disabled={busy}
              options={options}
              status={status}
              onStatusChange={form.setStatus}
              statuses={options.statuses}
              dueDate={dueDate}
              onDueDateChange={form.setDueDate}
              releaseId={releaseId}
              onReleaseChange={form.setReleaseId}
              releases={options.releases.map((release) => ({ key: release.id, name: release.name }))}
              componentId={componentId}
              onComponentChange={form.setComponentId}
              components={options.components.map((component) => ({ key: component.id, name: component.name }))}
              watcherIds={watcherIds}
              onWatcherIdsChange={form.setWatcherIds}
              watcherOptions={options.people}
            />

            <div className="mt-3 grid max-w-xs gap-1.5">
              <Label htmlFor={`${id}-start-date`}>{t("startDate")}</Label>
              <Input
                id={`${id}-start-date`}
                type="date"
                value={startDate}
                aria-invalid={Boolean(startDate && dueDate && startDate > dueDate) || undefined}
                onChange={(event) => setStartDate(event.target.value)}
              />
              {startDate && dueDate && startDate > dueDate ? (
                <p role="alert" className="text-xs text-destructive">
                  {t("startAfterDue")}
                </p>
              ) : null}
            </div>

            <CreateIssueStagedFiles
              id={id}
              staged={staged}
              onAddFiles={addFiles}
              onRemove={(entryId) => setStaged((current) => current.filter((item) => item.id !== entryId))}
            />

            {formError ? (
              <p role="alert" className="mt-3 text-xs text-destructive">
                {formError}
              </p>
            ) : null}
          </fieldset>
        </div>

        <DialogFooter className="shrink-0 border-t border-border px-5 py-3">
          <Button variant="secondary" disabled={busy} onClick={() => changeOpen(false)}>
            {t("cancel")}
          </Button>
          <Button disabled={!title.trim() || busy} onClick={() => void create()}>
            {busy ? t("creating") : t("createIssue")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { CreateIssueDialog };
