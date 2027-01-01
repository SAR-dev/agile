"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { createTicketAction } from "@/app/actions/tickets";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Priority } from "@/components/ui/ticket-meta";
import type { ActionResult } from "@/lib/action-result";
import { isSubmitEnter } from "@/lib/client/enter-submit";
import { cn, formatTicketKey } from "@/lib/utils";
import { clearDraft, type NewTicketDraft } from "./create-ticket-draft";
import { CreateTicketFields } from "./create-ticket-fields";
import type { LabelOption, ParentOption, SprintOption, TicketPerson } from "./pickers/types";
import { useTicketRefresh } from "./ticket-refresh";
import { useCreateTicketForm } from "./use-create-ticket-form";
import { useCreateTicketOptions } from "./use-create-ticket-options";
import { useTicketCreatedToast } from "./use-ticket-created-toast";

type CreateTicketDialogProps = {
  trigger?: React.ReactNode;
  children?: React.ReactNode;
  onCreate?: (draft: NewTicketDraft) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  workspaceId?: string;
  projectKey?: string;
  projects?: { key: string; name: string }[];
  people?: TicketPerson[];
  sprints?: SprintOption[];
  labels?: LabelOption[];
  parents?: ParentOption[];
  types?: import("@/lib/workspaces/ticket-types").TicketTypeView[];
  fields?: import("@/lib/projects/fields").ProjectFieldView[];
  /** Board column "Create" starts the ticket in that column's status. */
  defaultStatus?: string;
  /** Backlog section "Create" starts the ticket in that sprint. */
  defaultSprintId?: string;
  /** The epics page creates epics and nothing else. */
  defaultType?: string;
  /** "Add child" opens the dialog already parented to this ticket. */
  defaultParentId?: string;
  /** The inline composer's "More options" opens the dialog with the title already typed there. */
  defaultTitle?: string;
  className?: string;
};

function CreateTicketDialog({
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
}: CreateTicketDialogProps) {
  const t = useTranslations("tickets");
  const te = useTranslations("enums");
  const terr = useTranslations("errors");
  const priorityLabels: Record<Priority, string> = {
    highest: te("priority.highest"),
    high: te("priority.high"),
    medium: te("priority.medium"),
    low: te("priority.low"),
    lowest: te("priority.lowest"),
  };
  const showCreated = useTicketCreatedToast();
  const refresh = useTicketRefresh();
  const id = React.useId();
  const summaryRef = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [key, setKey] = React.useState(projectKey ?? "");
  const form = useCreateTicketForm({
    open,
    onOpenChange,
    workspaceId,
    key,
    defaultType,
    defaultSprintId,
    defaultParentId,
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
    description,
    assigneeId,
    sprintId,
    parentId,
    dueDate,
    estimate,
    customFields,
    setErrors,
    setFormError,
    errors,
    formError,
  } = form;
  const options = useCreateTicketOptions({
    isOpen,
    workspaceId,
    projectKey,
    key,
    setKey,
    initial: { projects, statuses: [], releases: [], components: [], people, sprints, labels, parents, types, fields, templates: [] },
  });

  // Ticket templates (B3): picking one prefills type+title here; the rest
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

  const create = async () => {
    if (busy) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setErrors({ title: t("summaryRequired") });
      summaryRef.current?.focus();
      return;
    }
    const draft: NewTicketDraft = {
      projectKey: key,
      type,
      priority,
      title: trimmed,
      description: description.trim(),
      assigneeId: assigneeId || null,
      sprintId: sprintId || null,
      parentId: parentId || null,
      dueDate: dueDate || null,
      estimate: estimate ?? null,
      // Only required fields are on the form, so a value kept from an older draft is not sent unseen.
      customFields: Object.fromEntries(
        Object.entries(customFields).filter(([fieldId]) => options.fields.some((field) => field.id === fieldId && field.required)),
      ),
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
      const result: ActionResult<{ id: string; projectKey: string; number: number }> = await createTicketAction({
        workspaceId,
        projectKey: key,
        title: draft.title,
        type,
        priority,
        status: defaultStatus,
        dueDate: dueDate || null,
        // Left out when empty so a template's description can apply.
        ...(draft.description ? { description: draft.description } : {}),
        assigneeId: draft.assigneeId,
        // Omit an unset sprint for children so the service can inherit the
        // parent's sprint; sending null explicitly would clear it.
        ...(draft.parentId && !draft.sprintId ? {} : { sprintId: draft.sprintId }),
        parentId: draft.parentId,
        // Left out when unset so a template's estimate can apply.
        ...(draft.estimate != null ? { estimate: draft.estimate } : {}),
        ...(draft.customFields && Object.keys(draft.customFields).length > 0 ? { customFields: draft.customFields } : {}),
        ...(templateId !== NO_TEMPLATE ? { templateId } : {}),
      });
      if (!result.ok) {
        setErrors(result.error.fields ?? {});
        setFormError(result.error.message);
        // Focus the first invalid field once it re-renders enabled (summary
        // ref covers title errors; aria-invalid covers the rest).
        setTimeout(() => {
          const invalid = document.querySelector('[data-slot="create-ticket-dialog"] [aria-invalid="true"]');
          if (invalid instanceof HTMLElement) invalid.focus();
          else summaryRef.current?.focus();
        }, 0);
        return;
      }
      const createdKey = formatTicketKey(result.data.projectKey, result.data.number);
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
        data-slot="create-ticket-dialog"
        onOpenAutoFocus={(event) => {
          // Summary is the one field every ticket needs; start there, not on Project.
          event.preventDefault();
          summaryRef.current?.focus();
        }}
        className={cn(
          "flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl",
          "max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:w-full max-sm:max-w-none max-sm:max-h-[92dvh] max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-xl",
          className,
        )}
        onKeyDown={(event) => {
          if (isSubmitEnter(event) && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void create();
          }
        }}
      >
        <DialogHeader className="shrink-0 px-5 pt-5 pr-12 pb-3">
          <DialogTitle>{t("newTicketIn", { project: activeProject ? activeProject.key : "…" })}</DialogTitle>
          <DialogDescription>{t("newTicketHint")}</DialogDescription>
        </DialogHeader>
        {/* The scroller is a plain block: a <fieldset> must not sit between it and the dialog, or the form never scrolls. */}
        <div data-slot="create-ticket-dialog-body" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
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
            <CreateTicketFields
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
              description={description}
              onDescriptionChange={form.setDescription}
              errors={errors}
              onSubmitEnter={() => void create()}
              priority={priority}
              onPriorityChange={form.setPriority}
              priorityLabels={priorityLabels}
              assigneeId={assigneeId}
              onAssigneeChange={form.setAssigneeId}
              sprintId={sprintId}
              onSprintChange={form.setSprintId}
              dueDate={dueDate}
              onDueDateChange={form.setDueDate}
              estimate={estimate}
              onEstimateChange={form.setEstimate}
              parentId={parentId}
              onParentChange={form.setParentId}
              disabled={busy}
              options={options}
            />

            {formError ? (
              <p role="alert" className="mt-3 text-xs text-destructive">
                {formError}
              </p>
            ) : null}
          </fieldset>
        </div>

        <DialogFooter className="shrink-0 border-t border-border px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="secondary" disabled={busy} onClick={() => changeOpen(false)}>
            {t("cancel")}
          </Button>
          <Button disabled={!title.trim() || busy} onClick={() => void create()}>
            {busy ? t("creating") : t("createTicket")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { CreateTicketDialog };
