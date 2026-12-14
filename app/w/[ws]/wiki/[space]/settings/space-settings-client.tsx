"use client";

import { Archive, Pencil, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createTemplateAction, deleteTemplateAction, restorePageAction } from "@/app/actions/wiki-pages";
import {
  archiveSpaceAction,
  removeSpaceMemberAction,
  restoreSpaceAction,
  setSpaceMemberAction,
  updateSpaceAction,
} from "@/app/actions/wiki-spaces";
import { PageHeader } from "@/components/shell/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type AccessRole, SpaceAccessTable, type SpaceMember } from "@/components/wiki/space-access-table";
import { focusFirstInvalidField } from "@/lib/client/use-action-feedback";

const FIELD_IDS: Record<string, string> = {
  name: "settings-name",
  icon: "settings-icon",
  description: "settings-description",
  defaultAccess: "settings-access",
};

const TEMPLATE_FIELD_IDS: Record<string, string> = {
  name: "template-name",
  description: "template-description",
};

type SpaceSettingsClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  description: string;
  icon: string;
  defaultAccess: "none" | "view" | "edit";
  members: SpaceMember[];
  archivedPages: { id: string; title: string }[];
  archived: boolean;
  canManage: boolean;
  canManageTemplates: boolean;
  templates: { id: string; name: string; description: string | null; isBuiltin: boolean }[];
};

const SECTION_TITLE = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

export function SpaceSettingsClient(props: SpaceSettingsClientProps) {
  const { workspaceSlug, workspaceId, spaceKey, canManage } = props;
  const router = useRouter();
  const t = useTranslations("spaceSettings");
  const tw = useTranslations("wiki");
  const tn = useTranslations("nav");
  const terr = useTranslations("errors");
  const [name, setName] = React.useState(props.spaceName);
  const [description, setDescription] = React.useState(props.description);
  const [icon, setIcon] = React.useState(props.icon);
  const [access, setAccess] = React.useState(props.defaultAccess);
  const [saving, setSaving] = React.useState(false);
  const [busyPageId, setBusyPageId] = React.useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [archiving, setArchiving] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);
  const [templateName, setTemplateName] = React.useState("");
  const [templateDescription, setTemplateDescription] = React.useState("");
  const [creatingTemplate, setCreatingTemplate] = React.useState(false);
  const [templateList, setTemplateList] = React.useState(props.templates);
  const [deletingTemplate, setDeletingTemplate] = React.useState<{ id: string; name: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = React.useState(false);

  const [generalErrors, setGeneralErrors] = React.useState<Record<string, string>>({});
  const [templateErrors, setTemplateErrors] = React.useState<Record<string, string>>({});

  const saveGeneral = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const result = await updateSpaceAction({
        workspaceId,
        spaceKey,
        name: name.trim(),
        description: description.trim() || null,
        icon: icon.trim() || null,
        defaultAccess: access,
      });
      if (!result.ok) {
        const fields = result.error?.fields ?? {};
        setGeneralErrors(fields);
        if (Object.keys(fields).length === 0) {
          toast.error(result.error?.message ?? terr("internal"));
        } else {
          setTimeout(() => focusFirstInvalidField(fields, FIELD_IDS), 0);
        }
        return;
      }
      setGeneralErrors({});
      toast.success(t("settingsSaved"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setSaving(false);
    }
  };

  const setMemberRole = async (id: string, role: AccessRole): Promise<boolean> => {
    try {
      const result = await setSpaceMemberAction({ workspaceId, spaceKey, userId: id, access: role });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        router.refresh();
        return false;
      }
      toast.success(t("accessUpdated"));
      router.refresh();
      return true;
    } catch {
      toast.error(terr("unexpected"));
      router.refresh();
      return false;
    }
  };

  const removeMember = async (id: string): Promise<boolean> => {
    try {
      const result = await removeSpaceMemberAction({ workspaceId, spaceKey, userId: id });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return false;
      }
      toast.success(t("memberRemoved"));
      router.refresh();
      return true;
    } catch {
      toast.error(terr("unexpected"));
      return false;
    }
  };

  const restorePage = async (pageId: string, title: string) => {
    setBusyPageId(pageId);
    try {
      const result = await restorePageAction({ workspaceId, spaceKey, pageId });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      toast.success(t("restoredPage", { title }));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusyPageId(null);
    }
  };

  const archiveSpace = async () => {
    setArchiving(true);
    try {
      const result = await archiveSpaceAction({ workspaceId, spaceKey });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      setArchiveOpen(false);
      toast.success(t("spaceArchived"));
      router.push(`/w/${workspaceSlug}/wiki`);
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setArchiving(false);
    }
  };

  const restoreSpace = async () => {
    setRestoring(true);
    try {
      const result = await restoreSpaceAction({ workspaceId, spaceKey });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      toast.success(t("spaceRestored"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setRestoring(false);
    }
  };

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
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <PageHeader title={t("title")} meta={spaceKey} />

      {!canManage ? (
        <Alert variant="info">
          <AlertTitle>{t("viewOnlyTitle")}</AlertTitle>
          <AlertDescription>{t("viewOnlyDescription")}</AlertDescription>
        </Alert>
      ) : null}

      <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
        <h2 className="text-lg font-semibold">{tn("general")}</h2>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => void saveGeneral(event)}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-name">{t("name")}</Label>
            <Input
              id="settings-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setGeneralErrors((prev) => ({ ...prev, name: "" }));
              }}
              disabled={!canManage || saving}
              aria-invalid={generalErrors.name ? true : undefined}
              aria-describedby={generalErrors.name ? "settings-name-error" : undefined}
            />
            <p id="settings-name-error" role={generalErrors.name ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
              {generalErrors.name ?? ""}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-key">{t("key")}</Label>
            <Input id="settings-key" value={spaceKey} readOnly disabled />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-icon">{t("icon")}</Label>
            <Input
              id="settings-icon"
              value={icon}
              onChange={(event) => {
                setIcon(event.target.value);
                setGeneralErrors((prev) => ({ ...prev, icon: "" }));
              }}
              disabled={!canManage || saving}
              aria-invalid={generalErrors.icon ? true : undefined}
              aria-describedby={generalErrors.icon ? "settings-icon-error" : undefined}
              maxLength={4}
            />
            <p id="settings-icon-error" role={generalErrors.icon ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
              {generalErrors.icon ?? ""}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-access">{t("defaultAccess")}</Label>
            <Select
              value={access}
              onValueChange={(value) => {
                setAccess(value === "none" || value === "view" || value === "edit" ? value : "view");
                setGeneralErrors((prev) => ({ ...prev, defaultAccess: "" }));
              }}
              disabled={!canManage || saving}
            >
              <SelectTrigger
                id="settings-access"
                aria-invalid={generalErrors.defaultAccess ? true : undefined}
                aria-describedby={generalErrors.defaultAccess ? "settings-access-error" : undefined}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("noAccess")}</SelectItem>
                <SelectItem value="view">{tw("spaceRoleView")}</SelectItem>
                <SelectItem value="edit">{tw("spaceRoleEdit")}</SelectItem>
              </SelectContent>
            </Select>
            <p
              id="settings-access-error"
              role={generalErrors.defaultAccess ? "alert" : undefined}
              className="min-h-4 text-xs text-destructive"
            >
              {generalErrors.defaultAccess ?? ""}
            </p>
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="settings-description">{t("description")}</Label>
            <Textarea
              id="settings-description"
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                setGeneralErrors((prev) => ({ ...prev, description: "" }));
              }}
              disabled={!canManage || saving}
              aria-invalid={generalErrors.description ? true : undefined}
              aria-describedby={generalErrors.description ? "settings-description-error" : undefined}
            />
            <p
              id="settings-description-error"
              role={generalErrors.description ? "alert" : undefined}
              className="min-h-4 text-xs text-destructive"
            >
              {generalErrors.description ?? ""}
            </p>
          </div>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" disabled={!canManage || saving}>
              {saving ? tw("saving") : t("saveChanges")}
            </Button>
          </div>
        </form>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>{t("access")}</h2>
        <SpaceAccessTable
          title={null}
          members={props.members}
          onChange={canManage ? (id: string, role: AccessRole) => setMemberRole(id, role) : undefined}
          onRemove={canManage ? (id) => removeMember(id) : undefined}
          onInvite={canManage ? () => router.push(`/w/${workspaceSlug}/settings/members`) : undefined}
          className={canManage ? undefined : "pointer-events-none opacity-60"}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>{t("archivedPages")}</h2>
        {props.archivedPages.length ? (
          <ul className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
            {props.archivedPages.map((page) => (
              <li key={page.id} className="flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent">
                <Archive className="size-4 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{page.title}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!canManage || busyPageId !== null}
                  onClick={() => void restorePage(page.id, page.title)}
                >
                  <RotateCcw className="size-4" /> {t("restore")}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title={t("noArchivedPages")} />
        )}
      </section>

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
                ) : props.canManageTemplates ? (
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
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>{t("dangerZone")}</h2>
        {props.archived ? (
          <Alert>
            <RotateCcw className="size-4" aria-hidden="true" />
            <AlertTitle>{t("archivedTitle")}</AlertTitle>
            <AlertDescription>
              {t("archivedBody")}
              <Button size="sm" className="mt-2" disabled={!canManage || restoring} onClick={() => void restoreSpace()}>
                {restoring ? t("restoring") : t("restoreSpace")}
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <Alert variant="destructive">
            <AlertTitle>{t("archiveTitle")}</AlertTitle>
            <AlertDescription>
              {t("archiveBody")}
              <Button variant="destructive" size="sm" className="mt-2" disabled={!canManage} onClick={() => setArchiveOpen(true)}>
                {t("archiveSpace")}
              </Button>
            </AlertDescription>
          </Alert>
        )}
      </section>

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

      <AlertDialog
        open={archiveOpen}
        onOpenChange={(open) => {
          if (!open && archiving) return;
          setArchiveOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("archiveDialogTitle", { name: props.spaceName })}</AlertDialogTitle>
            <AlertDialogDescription>{t("archiveDialogBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiving}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={archiving}
              onClick={(event) => {
                event.preventDefault();
                void archiveSpace();
              }}
            >
              {archiving ? t("archiving") : t("archiveSpace")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
