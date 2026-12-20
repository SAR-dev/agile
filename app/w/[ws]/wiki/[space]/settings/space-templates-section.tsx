"use client";

import { Copy, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createTemplateAction, deleteTemplateAction } from "@/app/actions/wiki-pages";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { focusFirstInvalidField } from "@/lib/client/use-action-feedback";
import { jsonToPlainText } from "@/lib/wiki/content-text";
import { SettingsSection } from "./settings-section";
import type { TemplateSummary } from "./space-settings-shared";

const TEMPLATE_FIELD_IDS: Record<string, string> = {
  name: "template-name",
  description: "template-description",
};

type SpaceTemplatesSectionProps = {
  workspaceId: string;
  workspaceSlug: string;
  spaceKey: string;
  canManage: boolean;
  canManageTemplates: boolean;
  templates: TemplateSummary[];
};

export function SpaceTemplatesSection(props: SpaceTemplatesSectionProps) {
  const { workspaceId, workspaceSlug, spaceKey, canManage, canManageTemplates } = props;
  const router = useRouter();
  const t = useTranslations("spaceSettings");
  const terr = useTranslations("errors");
  const [templateName, setTemplateName] = React.useState("");
  const [templateDescription, setTemplateDescription] = React.useState("");
  const [creatingTemplate, setCreatingTemplate] = React.useState(false);
  const [formOpen, setFormOpen] = React.useState(false);
  const [templateList, setTemplateList] = React.useState(props.templates);
  const [deletingTemplate, setDeletingTemplate] = React.useState<{ id: string; name: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = React.useState(false);
  const [previewing, setPreviewing] = React.useState<TemplateSummary | null>(null);
  const [duplicatingId, setDuplicatingId] = React.useState<string | null>(null);
  const [templateErrors, setTemplateErrors] = React.useState<Record<string, string>>({});

  const createTemplate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creatingTemplate) return;
    setCreatingTemplate(true);
    try {
      const result = await createTemplateAction({
        workspaceId,
        name: templateName,
        description: templateDescription || null,
        contentJson: null,
      });
      if (!result.ok) {
        const fields = result.error?.fields ?? {};
        setTemplateErrors(fields);
        if (Object.keys(fields).length === 0) {
          toast.error(result.error?.message ?? terr("internal"));
        } else {
          setTimeout(() => focusFirstInvalidField(fields, TEMPLATE_FIELD_IDS), 0);
        }
        return;
      }
      setTemplateErrors({});
      setTemplateList((prev) => [
        ...prev,
        {
          id: result.data.id,
          name: result.data.name,
          description: result.data.description,
          isBuiltin: result.data.isBuiltin,
          contentJson: null,
        },
      ]);
      setTemplateName("");
      setTemplateDescription("");
      setFormOpen(false);
      toast.success(t("templateCreated", { name: result.data.name }));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setCreatingTemplate(false);
    }
  };

  const deleteTemplate = async () => {
    if (!deletingTemplate) return;
    setDeleteBusy(true);
    try {
      const result = await deleteTemplateAction({ workspaceId, templateId: deletingTemplate.id });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      setTemplateList((prev) => prev.filter((template) => template.id !== deletingTemplate.id));
      setDeletingTemplate(null);
      toast.success(t("templateDeleted"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setDeleteBusy(false);
    }
  };

  // A built-in cannot be edited, so copy it into a normal workspace template and edit that.
  const duplicateTemplate = async (template: TemplateSummary) => {
    if (duplicatingId) return;
    setDuplicatingId(template.id);
    try {
      const result = await createTemplateAction({
        workspaceId,
        name: t("templateCopyName", { name: template.name }).slice(0, 120),
        description: template.description,
        contentJson: template.contentJson,
      });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      setTemplateList((prev) => [
        ...prev,
        {
          id: result.data.id,
          name: result.data.name,
          description: result.data.description,
          isBuiltin: result.data.isBuiltin,
          contentJson: template.contentJson,
        },
      ]);
      toast.success(t("templateCreated", { name: result.data.name }));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setDuplicatingId(null);
    }
  };

  const closeForm = () => {
    setFormOpen(false);
    setTemplateName("");
    setTemplateDescription("");
    setTemplateErrors({});
  };

  return (
    <SettingsSection
      id="settings-templates"
      title={t("pageTemplates")}
      flush
      action={
        canManage && !formOpen ? (
          <Button type="button" size="sm" variant="secondary" onClick={() => setFormOpen(true)}>
            <Plus className="size-4" /> {t("createTemplate")}
          </Button>
        ) : null
      }
    >
      {formOpen ? (
        <form
          className="grid gap-x-4 gap-y-4 border-b border-border bg-muted/40 p-4 sm:grid-cols-2"
          onSubmit={(event) => void createTemplate(event)}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="template-name">{t("templateName")}</Label>
            <Input
              id="template-name"
              value={templateName}
              maxLength={120}
              required
              autoFocus
              disabled={creatingTemplate}
              aria-invalid={templateErrors.name ? true : undefined}
              aria-describedby={templateErrors.name ? "template-name-error" : undefined}
              onChange={(event) => {
                setTemplateName(event.target.value);
                setTemplateErrors((prev) => ({ ...prev, name: "" }));
              }}
            />
            {templateErrors.name ? (
              <p id="template-name-error" role="alert" className="text-xs text-destructive">
                {templateErrors.name}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="template-description">{t("description")}</Label>
            <Input
              id="template-description"
              value={templateDescription}
              maxLength={500}
              disabled={creatingTemplate}
              aria-invalid={templateErrors.description ? true : undefined}
              aria-describedby={templateErrors.description ? "template-description-error" : undefined}
              onChange={(event) => {
                setTemplateDescription(event.target.value);
                setTemplateErrors((prev) => ({ ...prev, description: "" }));
              }}
            />
            {templateErrors.description ? (
              <p id="template-description-error" role="alert" className="text-xs text-destructive">
                {templateErrors.description}
              </p>
            ) : null}
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" disabled={creatingTemplate} onClick={closeForm}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={!canManage || creatingTemplate || !templateName.trim()}>
              {creatingTemplate ? t("creating") : t("createTemplate")}
            </Button>
          </div>
        </form>
      ) : null}

      {templateList.length ? (
        <ul className="flex flex-col divide-y divide-border">
          {templateList.map((template) => (
            <li key={template.id} className="flex min-h-14 items-center gap-3 px-4 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{template.name}</span>
                {template.description ? (
                  <span className="block text-xs text-muted-foreground sm:truncate">{template.description}</span>
                ) : null}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("previewTemplate")}
                  title={t("previewTemplate")}
                  onClick={() => setPreviewing(template)}
                >
                  <Eye className="size-4" />
                </Button>
                {template.isBuiltin ? (
                  <>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{t("builtinTemplate")}</span>
                    {canManageTemplates ? (
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t("duplicateTemplate")}
                        title={t("duplicateTemplate")}
                        disabled={duplicatingId !== null}
                        aria-busy={duplicatingId === template.id || undefined}
                        onClick={() => void duplicateTemplate(template)}
                      >
                        <Copy className="size-4" />
                      </Button>
                    ) : null}
                  </>
                ) : canManageTemplates ? (
                  <>
                    <Button asChild size="sm" variant="ghost">
                      <Link href={`/w/${workspaceSlug}/wiki/${spaceKey}/settings/templates/${template.id}/edit`}>
                        <Pencil className="size-4" /> {t("editTemplate")}
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("deleteTemplate")}
                      title={t("deleteTemplate")}
                      onClick={() => setDeletingTemplate({ id: template.id, name: template.name })}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="p-4 text-sm text-muted-foreground">{t("noTemplates")}</p>
      )}

      <AlertDialog
        open={deletingTemplate !== null}
        onOpenChange={(open) => {
          if (!open && deleteBusy) return;
          if (!open) setDeletingTemplate(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTemplateTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteTemplateBody", { name: deletingTemplate?.name ?? "" })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteBusy}
              onClick={(event) => {
                event.preventDefault();
                void deleteTemplate();
              }}
            >
              {t("deleteTemplate")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={previewing !== null} onOpenChange={(open) => (!open ? setPreviewing(null) : undefined)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{previewing?.name}</DialogTitle>
            <DialogDescription>{previewing?.description ?? t("previewTemplateHint")}</DialogDescription>
          </DialogHeader>
          <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
            {jsonToPlainText(previewing?.contentJson)}
          </pre>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setPreviewing(null)}>
              {t("cancel")}
            </Button>
            {previewing && canManageTemplates ? (
              <Button
                type="button"
                disabled={duplicatingId !== null}
                onClick={() => {
                  const template = previewing;
                  setPreviewing(null);
                  void duplicateTemplate(template);
                }}
              >
                {t("duplicateTemplate")}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsSection>
  );
}
