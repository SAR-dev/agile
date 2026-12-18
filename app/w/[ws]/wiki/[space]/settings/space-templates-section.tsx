"use client";

import { Pencil, Trash2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { focusFirstInvalidField } from "@/lib/client/use-action-feedback";
import { SECTION_TITLE, type TemplateSummary } from "./space-settings-shared";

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
  const [templateList, setTemplateList] = React.useState(props.templates);
  const [deletingTemplate, setDeletingTemplate] = React.useState<{ id: string; name: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = React.useState(false);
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
        { id: result.data.id, name: result.data.name, description: result.data.description, isBuiltin: result.data.isBuiltin },
      ]);
      setTemplateName("");
      setTemplateDescription("");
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

  return (
    <section className="flex flex-col gap-3">
      <h2 className={SECTION_TITLE}>{t("pageTemplates")}</h2>
      <form className="flex max-w-lg flex-col gap-2" onSubmit={(event) => void createTemplate(event)}>
        <Label htmlFor="template-name">{t("templateName")}</Label>
        <Input
          id="template-name"
          value={templateName}
          maxLength={120}
          required
          disabled={creatingTemplate}
          aria-invalid={templateErrors.name ? true : undefined}
          aria-describedby={templateErrors.name ? "template-name-error" : undefined}
          onChange={(event) => {
            setTemplateName(event.target.value);
            setTemplateErrors((prev) => ({ ...prev, name: "" }));
          }}
        />
        <p id="template-name-error" role={templateErrors.name ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
          {templateErrors.name ?? ""}
        </p>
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
        <p
          id="template-description-error"
          role={templateErrors.description ? "alert" : undefined}
          className="min-h-4 text-xs text-destructive"
        >
          {templateErrors.description ?? ""}
        </p>
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={!canManage || creatingTemplate || !templateName.trim()}>
            {creatingTemplate ? t("creating") : t("createTemplate")}
          </Button>
        </div>
      </form>
      {templateList.length ? (
        <ul className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
          {templateList.map((template) => (
            <li key={template.id} className="flex min-h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent">
              <span className="min-w-0 flex-1 truncate font-medium">{template.name}</span>
              {template.description ? (
                <span className="hidden max-w-56 truncate text-xs text-muted-foreground sm:inline">{template.description}</span>
              ) : null}
              {template.isBuiltin ? (
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{t("builtinTemplate")}</span>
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
                    onClick={() => setDeletingTemplate({ id: template.id, name: template.name })}
                  >
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noTemplates")}</p>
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
    </section>
  );
}
