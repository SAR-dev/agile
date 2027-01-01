"use client";

import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createRecurringRuleAction, recurringRuleAction } from "@/app/actions/automations";
import {
  createTicketTemplateAction,
  deleteTicketTemplateAction,
  setDefaultTicketTemplateAction,
  updateTicketTemplateAction,
} from "@/app/actions/tickets";
import { CustomFieldInput } from "@/components/tickets/custom-field-input";
import type { TicketPerson } from "@/components/tickets/pickers/types";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { ScheduleInput } from "@/components/ui/schedule-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { RecurringRuleView } from "@/lib/automations/service";
import { formatDate } from "@/lib/format/date";
import type { ProjectFieldView } from "@/lib/projects/fields";
import type { ScheduleValue } from "@/lib/schedule";
import type { TicketTemplateView } from "@/lib/tickets/templates";

type TemplateType = { id: string; key: string; name: string };

function formatChecklist(items: { label: string; done: boolean }[]): string {
  return items.map((item) => `${item.done ? "[x] " : "[ ] "}${item.label}`).join("\n");
}

function parseChecklist(text: string): { label: string; done: boolean }[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ done: /^\[[xX]\]/.test(line), label: line.replace(/^\[(?:[xX]| )\]\s+/, "") }));
}

function parseTitles(text: string): { title: string; checklist: { label: string; done: boolean }[] }[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((title) => ({ title, checklist: [] }));
}

/** Ticket templates for one project (B3): leads author/edit/delete; everyone can see the list. */
function defaultSchedule(): ScheduleValue {
  const tomorrow = new Date(Date.now() + 86_400_000);
  return { cadence: "weekly", weekdays: [1], monthDay: 1, startDate: tomorrow.toISOString().slice(0, 10) };
}

export function TicketTemplatesClient({
  workspaceId,
  projectKey,
  initial,
  types,
  fields,
  people,
  canManage,
  recurring = [],
  canManageRecurring = false,
}: {
  workspaceId: string;
  projectKey: string;
  initial: TicketTemplateView[];
  types: TemplateType[];
  fields: ProjectFieldView[];
  people: TicketPerson[];
  canManage: boolean;
  /** Recurring rules for this project's templates (B4); owners only. */
  recurring?: RecurringRuleView[];
  canManageRecurring?: boolean;
}) {
  const t = useTranslations("projectSettings");
  const locale = useLocale();
  const [rows, setRows] = React.useState(initial);
  const [open, setOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [name, setName] = React.useState("");
  const [typeId, setTypeId] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [checklistText, setChecklistText] = React.useState("");
  const [subtasksText, setSubtasksText] = React.useState("");
  const [customValues, setCustomValues] = React.useState<Record<string, unknown>>({});
  const [isDefault, setIsDefault] = React.useState(false);
  const [recurringRows, setRecurringRows] = React.useState(recurring);
  const [repeatFor, setRepeatFor] = React.useState<TicketTemplateView | null>(null);
  const [schedule, setSchedule] = React.useState<ScheduleValue>(defaultSchedule);
  const [repeatBusy, setRepeatBusy] = React.useState(false);

  React.useEffect(() => setRecurringRows(recurring), [recurring]);

  const ruleFor = (templateId: string) => recurringRows.find((row) => row.templateId === templateId);

  const submitRepeat = async () => {
    if (!repeatFor) return;
    setRepeatBusy(true);
    const result = await createRecurringRuleAction({ workspaceId, projectKey, templateId: repeatFor.id, schedule });
    setRepeatBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setRecurringRows((prev) => [...prev, result.data]);
    setRepeatFor(null);
    toast.success(t("recurringCreated"));
  };

  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [deletingTemplate, setDeletingTemplate] = React.useState<TicketTemplateView | null>(null);
  const [deletingRule, setDeletingRule] = React.useState<RecurringRuleView | null>(null);

  const toggleRecurring = async (rule: RecurringRuleView) => {
    if (busyId) return;
    setBusyId(rule.id);
    try {
      const result = await recurringRuleAction({ workspaceId, ruleId: rule.id, enabled: !rule.enabled });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      if ("enabled" in result.data) {
        const enabled = result.data.enabled;
        setRecurringRows((prev) => prev.map((row) => (row.id === rule.id ? { ...row, enabled } : row)));
      }
    } finally {
      setBusyId(null);
    }
  };

  const removeRecurring = async (rule: RecurringRuleView) => {
    if (busyId) return;
    setBusyId(rule.id);
    try {
      const result = await recurringRuleAction({ workspaceId, ruleId: rule.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeletingRule(null);
      setRecurringRows((prev) => prev.filter((row) => row.id !== rule.id));
      toast.success(t("recurringDeleted"));
    } finally {
      setBusyId(null);
    }
  };

  React.useEffect(() => setRows(initial), [initial]);

  const openCreate = () => {
    setEditingId(null);
    setName("");
    setTypeId(types[0]?.id ?? "");
    setTitle("");
    setDescription("");
    setChecklistText("");
    setSubtasksText("");
    setCustomValues({});
    setIsDefault(false);
    setOpen(true);
  };

  const openEdit = (row: TicketTemplateView) => {
    setEditingId(row.id);
    setName(row.name);
    setTypeId(row.typeId);
    setTitle(row.title);
    setDescription(row.description);
    setChecklistText(formatChecklist(row.checklist));
    setSubtasksText(row.subtasks.map((subtask) => subtask.title).join("\n"));
    setCustomValues(row.customValues);
    setIsDefault(row.isDefault);
    setOpen(true);
  };

  const submit = async () => {
    if (!name.trim() || !typeId) return;
    setBusy(true);
    const payload = {
      workspaceId,
      projectKey,
      name: name.trim(),
      typeId,
      title: title.trim(),
      description,
      checklist: parseChecklist(checklistText),
      subtasks: parseTitles(subtasksText),
      customFields: customValues,
      isDefault,
    };
    const result = editingId
      ? await updateTicketTemplateAction({ ...payload, templateId: editingId })
      : await createTicketTemplateAction(payload);
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setRows((prev) => {
      const others = prev.filter((row) => row.id !== result.data.id);
      const cleared = result.data.isDefault
        ? others.map((row) => (row.typeId === result.data.typeId ? { ...row, isDefault: false } : row))
        : others;
      return [...cleared, result.data].sort((a, b) => a.name.localeCompare(b.name));
    });
    setOpen(false);
    toast.success(editingId ? t("ticketTemplateSaved") : t("ticketTemplateCreated"));
  };

  const remove = async (row: TicketTemplateView) => {
    if (busyId) return;
    setBusyId(row.id);
    try {
      const result = await deleteTicketTemplateAction({ workspaceId, projectKey, templateId: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeletingTemplate(null);
      setRows((prev) => prev.filter((item) => item.id !== row.id));
      toast.success(t("ticketTemplateDeleted"));
    } finally {
      setBusyId(null);
    }
  };

  const makeDefault = async (row: TicketTemplateView) => {
    if (busyId) return;
    setBusyId(row.id);
    try {
      const result = await setDefaultTicketTemplateAction({ workspaceId, projectKey, templateId: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRows((prev) => prev.map((item) => (item.typeId === row.typeId ? { ...item, isDefault: item.id === row.id } : item)));
      toast.success(t("ticketTemplateSaved"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t("ticketTemplatesTitle")}</h2>
        {canManage ? (
          <Button type="button" size="sm" variant="secondary" onClick={openCreate}>
            <Plus className="size-4" /> {t("addTicketTemplate")}
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t("ticketTemplatesHint")}</p>

      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("noTicketTemplates")}</p>
      ) : (
        <div className="mt-3 divide-y divide-border rounded-lg border border-border">
          {rows.map((row) => (
            <div key={row.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="text-sm font-medium">{row.name}</span>
              <span className="text-xs text-muted-foreground">{row.typeName}</span>
              {row.isDefault ? <Lozenge>{t("ticketTemplateDefault")}</Lozenge> : null}
              {(() => {
                const rule = ruleFor(row.id);
                if (!rule && !canManageRecurring) return null;
                return (
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {rule ? (
                      <>
                        {rule.enabled && rule.nextRunAt
                          ? t("recurringNextRun", { date: formatDate(rule.nextRunAt, locale) })
                          : t("recurringPaused")}
                        {canManageRecurring ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busyId === rule.id}
                              aria-busy={busyId === rule.id || undefined}
                              onClick={() => void toggleRecurring(rule)}
                            >
                              {rule.enabled ? t("pauseRecurring") : t("resumeRecurring")}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busyId === rule.id}
                              className="text-destructive"
                              onClick={() => setDeletingRule(rule)}
                            >
                              {t("deleteRecurring")}
                            </Button>
                          </>
                        ) : null}
                      </>
                    ) : canManageRecurring ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setSchedule(defaultSchedule());
                          setRepeatFor(row);
                        }}
                      >
                        {t("repeatTemplate")}
                      </Button>
                    ) : null}
                  </span>
                );
              })()}
              {canManage ? (
                <span className="ml-auto flex gap-1.5">
                  {!row.isDefault ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === row.id}
                      aria-busy={busyId === row.id || undefined}
                      onClick={() => void makeDefault(row)}
                    >
                      {t("ticketTemplateSetDefault")}
                    </Button>
                  ) : null}
                  <Button type="button" size="sm" variant="ghost" onClick={() => openEdit(row)}>
                    {t("editTicketTemplate")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyId === row.id}
                    className="text-destructive"
                    onClick={() => setDeletingTemplate(row)}
                  >
                    {t("deleteTicketTemplate")}
                  </Button>
                </span>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
            className="grid gap-3"
          >
            <DialogHeader>
              <DialogTitle>{editingId ? t("editTicketTemplate") : t("addTicketTemplate")}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="ticket-template-name">{t("ticketTemplateName")}</Label>
                <Input id="ticket-template-name" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ticket-template-type">{t("ticketTemplateType")}</Label>
                <Select value={typeId} onValueChange={setTypeId}>
                  <SelectTrigger id="ticket-template-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {types.map((type) => (
                      <SelectItem key={type.id} value={type.id}>
                        {type.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ticket-template-title">{t("ticketTemplateTitleField")}</Label>
                <Input id="ticket-template-title" value={title} maxLength={255} onChange={(event) => setTitle(event.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ticket-template-description">{t("ticketTemplateDescription")}</Label>
                <Textarea
                  id="ticket-template-description"
                  rows={4}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ticket-template-checklist">{t("ticketTemplateChecklist")}</Label>
                <Textarea
                  id="ticket-template-checklist"
                  rows={4}
                  value={checklistText}
                  placeholder={t("ticketTemplateChecklistPlaceholder")}
                  onChange={(event) => setChecklistText(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">{t("ticketTemplateChecklistHint")}</p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ticket-template-subtasks">{t("ticketTemplateSubtasks")}</Label>
                <Textarea
                  id="ticket-template-subtasks"
                  rows={3}
                  value={subtasksText}
                  onChange={(event) => setSubtasksText(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">{t("ticketTemplateSubtasksHint")}</p>
              </div>
              {fields.map((field) => (
                <div key={field.id} className="grid gap-1.5">
                  <Label>{field.label}</Label>
                  <CustomFieldInput
                    field={field}
                    value={customValues[field.id] ?? null}
                    people={people}
                    onChange={(value) => setCustomValues((prev) => ({ ...prev, [field.id]: value }))}
                  />
                </div>
              ))}
              <div className="flex items-center gap-2">
                <Checkbox id="ticket-template-default" checked={isDefault} onCheckedChange={(checked) => setIsDefault(checked === true)} />
                <Label htmlFor="ticket-template-default" className="font-normal">
                  {t("ticketTemplateDefaultForType")}
                </Label>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={busy || !name.trim() || !typeId}>
                {editingId ? t("ticketTemplateSave") : t("addTicketTemplate")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deletingTemplate !== null}
        onOpenChange={(open) => {
          if (!open && busyId) return;
          if (!open) setDeletingTemplate(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTicketTemplateTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteTicketTemplateBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId !== null}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busyId !== null}
              aria-busy={busyId !== null || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deletingTemplate) void remove(deletingTemplate);
              }}
            >
              {t("deleteTicketTemplate")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deletingRule !== null}
        onOpenChange={(open) => {
          if (!open && busyId) return;
          if (!open) setDeletingRule(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteRecurringTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteRecurringBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId !== null}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busyId !== null}
              aria-busy={busyId !== null || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deletingRule) void removeRecurring(deletingRule);
              }}
            >
              {t("deleteRecurring")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={repeatFor !== null}
        onOpenChange={(next) => {
          if (!next && repeatBusy) return;
          if (!next) setRepeatFor(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submitRepeat();
            }}
            className="grid gap-3"
          >
            <DialogHeader>
              <DialogTitle>{repeatFor ? t("repeatTemplateFor", { name: repeatFor.name }) : t("repeatTemplate")}</DialogTitle>
            </DialogHeader>
            <ScheduleInput value={schedule} onChange={setSchedule} disabled={repeatBusy} />
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={repeatBusy} onClick={() => setRepeatFor(null)}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={repeatBusy}>
                {t("createRecurring")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
