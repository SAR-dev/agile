"use client";

import { Plus, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { createProjectAction, createProjectTemplateAction, deleteProjectTemplateAction, toggleStarAction } from "@/app/actions/projects";
import { PersonLink } from "@/components/people/person-link";
import { IconPresetGrid } from "@/components/projects/icon-preset-grid";
import { ProjectIcon } from "@/components/projects/project-icon";
import { PageBody, PageHeader } from "@/components/shell/page-header";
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
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { focusFirstInvalidField } from "@/lib/client/use-action-feedback";
import { PROJECT_ICONS_CHANGED, type ProjectIconPreset } from "@/lib/projects/icons";
import type { ProjectTemplateView } from "@/lib/projects/templates";
import { cn } from "@/lib/utils";

const NO_TEMPLATE = "__none__";

type ProjectRow = {
  id: string;
  key: string;
  name: string;
  iconKey: string | null;
  archived: boolean;
  starred: boolean;
  lead: { id: string; name: string; avatarUrl?: string | null };
  sprint: { name: string; pointsCompleted: number; pointsCommitted: number } | null;
  openTickets: number;
  created: string;
};

function progress(completed: number, total: number) {
  return total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
}

export function ProjectsClient({
  rows,
  leads,
  role,
  base,
  workspaceId,
  templates = [],
}: {
  rows: ProjectRow[];
  leads: { id: string; name: string }[];
  role: "owner" | "member";
  base: string;
  workspaceId: string;
  /** Project templates (D5) offered in the create dialog and listed below. */
  templates?: ProjectTemplateView[];
}) {
  const router = useRouter();
  const t = useTranslations("projects");
  const nav = useTranslations("nav");
  const tps = useTranslations("projectSettings");
  const te = useTranslations("enums");
  const terr = useTranslations("errors");
  const [showArchived, setShowArchived] = useState(false);
  const [starred, setStarred] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.map((row) => [row.id, row.starred])));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [leadId, setLeadId] = useState(leads[0]?.id ?? "");
  const [templateId, setTemplateId] = useState(NO_TEMPLATE);
  const [rolePreset, setRolePreset] = useState("open");
  const [iconPreset, setIconPreset] = useState<ProjectIconPreset | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [templateSource, setTemplateSource] = useState(rows.find((row) => !row.archived)?.key ?? "");
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});
  const [starBusyId, setStarBusyId] = useState<string | null>(null);
  const starBusyRef = useRef(false);
  const [deletingTemplate, setDeletingTemplate] = useState<ProjectTemplateView | null>(null);
  const [templatePending, setTemplatePending] = useState(false);

  const visible = rows.filter((row) => showArchived || !row.archived);
  async function toggleStar(row: ProjectRow) {
    if (starBusyRef.current) return;
    starBusyRef.current = true;
    setStarBusyId(row.id);
    const next = !starred[row.id];
    try {
      const result = await toggleStarAction({ workspaceId, targetType: "project", targetId: row.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setStarred((current) => ({ ...current, [row.id]: next }));
      window.dispatchEvent(new Event(PROJECT_ICONS_CHANGED));
      toast.success(next ? t("starredToast", { name: row.name }) : t("unstarredToast", { name: row.name }));
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      starBusyRef.current = false;
      setStarBusyId(null);
    }
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const projectName = name.trim();
    const projectKey = key.trim().toUpperCase();
    setCreating(true);
    setCreateErrors({});
    try {
      const result = await createProjectAction({
        workspaceId,
        key: projectKey,
        name: projectName,
        leadId: leadId || null,
        ...(templateId !== NO_TEMPLATE ? { templateId } : {}),
        rolePreset,
        iconPreset,
      });
      if (!result.ok) {
        if (result.error.fields) {
          setCreateErrors(result.error.fields);
          focusFirstInvalidField(result.error.fields, { name: "project-name", key: "project-key" });
        }
        toast.error(result.error.message);
        return;
      }
      toast.success(t("created"), { description: `${result.data.name} (${result.data.key})` });
      setName("");
      setKey("");
      setTemplateId(NO_TEMPLATE);
      setRolePreset("open");
      setIconPreset(null);
      window.dispatchEvent(new Event(PROJECT_ICONS_CHANGED));
      setDialogOpen(false);
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setCreating(false);
    }
  }

  async function saveTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!templateName.trim() || !templateSource || templatePending) return;
    setTemplatePending(true);
    try {
      const result = await createProjectTemplateAction({ workspaceId, name: templateName.trim(), sourceProjectKey: templateSource });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setTemplateName("");
      setTemplateDialogOpen(false);
      toast.success(t("templateCreated"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setTemplatePending(false);
    }
  }

  async function removeTemplate(template: ProjectTemplateView) {
    if (templatePending) return;
    setTemplatePending(true);
    try {
      const result = await deleteProjectTemplateAction({ workspaceId, templateId: template.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeletingTemplate(null);
      toast.success(t("templateDeleted"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setTemplatePending(false);
    }
  }

  return (
    <>
      <PageHeader
        title={nav("projects")}
        meta={t("activeCount", { count: rows.filter((row) => !row.archived).length })}
        actions={
          <>
            <div className="flex items-center gap-2">
              <Checkbox
                id="show-archived"
                aria-label={t("showArchived")}
                checked={showArchived}
                onCheckedChange={(value) => setShowArchived(value === true)}
              />
              <Label htmlFor="show-archived">{t("showArchived")}</Label>
            </div>
            {role === "owner" ? (
              <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogTrigger asChild>
                  <Button>
                    <Plus className="size-4" aria-hidden="true" />
                    {t("create")}
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>{t("create")}</DialogTitle>
                    <DialogDescription>{t("createDescription")}</DialogDescription>
                  </DialogHeader>
                  <form onSubmit={createProject}>
                    <fieldset disabled={creating} className="m-0 grid min-w-0 gap-3 border-0 p-0">
                      <div className="grid gap-1">
                        <Label htmlFor="project-name">{t("name")}</Label>
                        <Input
                          id="project-name"
                          maxLength={15}
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          required
                          aria-invalid={createErrors.name ? true : undefined}
                          aria-describedby={createErrors.name ? "project-name-error" : undefined}
                        />
                        {createErrors.name ? (
                          <p id="project-name-error" role="alert" className="text-xs text-destructive">
                            {createErrors.name}
                          </p>
                        ) : null}
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor="project-key">{t("key")}</Label>
                        <Input
                          id="project-key"
                          value={key}
                          onChange={(event) => setKey(event.target.value)}
                          maxLength={4}
                          required
                          aria-invalid={createErrors.key ? true : undefined}
                          aria-describedby={createErrors.key ? "project-key-error" : undefined}
                        />
                        {createErrors.key ? (
                          <p id="project-key-error" role="alert" className="text-xs text-destructive">
                            {createErrors.key}
                          </p>
                        ) : null}
                      </div>
                      {templates.length > 0 ? (
                        <div className="grid gap-1">
                          <Label htmlFor="project-template">{t("startFromTemplate")}</Label>
                          <Select value={templateId} onValueChange={setTemplateId}>
                            <SelectTrigger id="project-template">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NO_TEMPLATE}>{t("noTemplate")}</SelectItem>
                              {templates.map((template) => (
                                <SelectItem key={template.id} value={template.id}>
                                  {template.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : null}
                      <div className="grid gap-1">
                        <Label htmlFor="project-role-preset">{tps("rolePreset")}</Label>
                        <Select value={rolePreset} onValueChange={setRolePreset}>
                          <SelectTrigger id="project-role-preset">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="open">{tps("rolePresetOpen")}</SelectItem>
                            <SelectItem value="core-team">{tps("rolePresetCoreTeam")}</SelectItem>
                            <SelectItem value="stakeholders">{tps("rolePresetStakeholders")}</SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">{tps("rolePresetHint")}</p>
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor="project-lead">{t("lead")}</Label>
                        <Select value={leadId} onValueChange={setLeadId}>
                          <SelectTrigger id="project-lead">
                            <SelectValue placeholder={t("chooseLead")} />
                          </SelectTrigger>
                          <SelectContent>
                            {leads.map((lead) => (
                              <SelectItem key={lead.id} value={lead.id}>
                                {lead.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-1">
                        <span className="text-xs font-medium">{tps("iconOptional")}</span>
                        <IconPresetGrid value={iconPreset} onSelect={(preset) => setIconPreset(preset === iconPreset ? null : preset)} />
                      </div>
                      <DialogFooter>
                        <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                          {t("cancel")}
                        </Button>
                        <Button type="submit">{t("submit")}</Button>
                      </DialogFooter>
                    </fieldset>
                  </form>
                </DialogContent>
              </Dialog>
            ) : null}
          </>
        }
      />
      <PageBody>
        {visible.length === 0 ? (
          <EmptyState title={rows.length === 0 ? (role === "owner" ? t("noProjectsOwner") : t("noProjectsMember")) : t("noMatch")} />
        ) : (
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <span className="sr-only">{t("starredColumn")}</span>
                  </TableHead>
                  <TableHead className="w-20">{t("keyColumn")}</TableHead>
                  <TableHead>{t("nameColumn")}</TableHead>
                  <TableHead>{t("leadColumn")}</TableHead>
                  <TableHead>{t("activeSprintColumn")}</TableHead>
                  <TableHead className="w-20">{t("openTicketsColumn")}</TableHead>
                  <TableHead className="w-24">{t("createdColumn")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((row) => {
                  const value = progress(row.sprint?.pointsCompleted ?? 0, row.sprint?.pointsCommitted ?? 0);
                  return (
                    <TableRow key={row.id} className={row.archived ? "opacity-60" : undefined}>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={starBusyId !== null}
                          aria-busy={starBusyId === row.id || undefined}
                          aria-label={starred[row.id] ? t("unstar", { name: row.name }) : t("star", { name: row.name })}
                          onClick={() => void toggleStar(row)}
                        >
                          <Star className={cn("size-4", starred[row.id] && "fill-current text-primary")} aria-hidden="true" />
                        </Button>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        <Link href={`${base}/p/${row.key}/board`}>{row.key}</Link>
                      </TableCell>
                      <TableCell>
                        <Link href={`${base}/p/${row.key}/board`} className="flex items-center gap-2 font-medium">
                          <ProjectIcon projectId={row.id} projectKey={row.key} iconKey={row.iconKey} />
                          {row.name}
                          {row.archived ? <Lozenge className="ml-2">{t("archived")}</Lozenge> : null}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <span className="flex items-center gap-2">
                          <PersonLink id={row.lead.id} className="inline-flex min-w-0 items-center gap-2">
                            <UserAvatar name={row.lead.name} id={row.lead.id} src={row.lead.avatarUrl} className="size-6" />
                            <span>{row.lead.name}</span>
                          </PersonLink>
                        </span>
                      </TableCell>
                      <TableCell>
                        {row.sprint ? (
                          <span className="flex items-center gap-2">
                            <Lozenge tone="progress">{te("sprintState.active")}</Lozenge>
                            <span
                              role="progressbar"
                              aria-label={t("sprintProgressAria", { name: row.name })}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={value}
                              className="h-1.5 w-20 overflow-hidden rounded-full bg-secondary"
                            >
                              <span className="block h-full rounded-full bg-status-progress-bar" style={{ width: `${value}%` }} />
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {t("sprintPoints", { done: row.sprint.pointsCompleted, total: row.sprint.pointsCommitted })}
                            </span>
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">{t("noActiveSprint")}</span>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{row.openTickets}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{row.created}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <section className="rounded-lg border border-border bg-card p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">{t("projectTemplatesTitle")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t("projectTemplatesHint")}</p>
            </div>
            {role === "owner" && rows.some((row) => !row.archived) ? (
              <Dialog open={templateDialogOpen} onOpenChange={setTemplateDialogOpen}>
                <DialogTrigger asChild>
                  <Button type="button" variant="secondary">
                    <Plus className="size-4" aria-hidden="true" />
                    {t("saveAsTemplate")}
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{t("saveAsTemplate")}</DialogTitle>
                    <DialogDescription>{t("projectTemplatesHint")}</DialogDescription>
                  </DialogHeader>
                  <form onSubmit={saveTemplate}>
                    <fieldset disabled={templatePending} className="m-0 grid min-w-0 gap-3 border-0 p-0">
                      <div className="grid gap-1.5">
                        <Label htmlFor="new-template-name">{t("templateName")}</Label>
                        <Input
                          id="new-template-name"
                          value={templateName}
                          maxLength={80}
                          required
                          onChange={(event) => setTemplateName(event.target.value)}
                        />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor="template-source">{t("templateSource")}</Label>
                        <Select value={templateSource} onValueChange={setTemplateSource}>
                          <SelectTrigger id="template-source">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {rows
                              .filter((row) => !row.archived)
                              .map((row) => (
                                <SelectItem key={row.key} value={row.key}>
                                  {row.key}-{row.name}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <DialogFooter>
                        <Button type="button" variant="secondary" onClick={() => setTemplateDialogOpen(false)}>
                          {t("cancel")}
                        </Button>
                        <Button type="submit" disabled={!templateName.trim() || !templateSource}>
                          {t("saveAsTemplate")}
                        </Button>
                      </DialogFooter>
                    </fieldset>
                  </form>
                </DialogContent>
              </Dialog>
            ) : null}
          </div>
          {templates.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{t("noProjectTemplates")}</p>
          ) : (
            <div className="mt-3 divide-y divide-border rounded-lg border border-border">
              {templates.map((template) => (
                <div key={template.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="text-sm font-medium">{template.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {t("templateCounts", {
                      fields: template.fieldCount,
                      labels: template.labelCount,
                      components: template.componentCount,
                      releases: template.releaseCount,
                    })}
                  </span>
                  {role === "owner" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="ml-auto text-destructive"
                      disabled={templatePending}
                      onClick={() => setDeletingTemplate(template)}
                    >
                      {t("deleteTemplate")}
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>

        <AlertDialog
          open={deletingTemplate !== null}
          onOpenChange={(open) => {
            if (!open && !templatePending) setDeletingTemplate(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("deleteTemplateTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("deleteTemplateBody", { name: deletingTemplate?.name ?? "" })}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={templatePending}>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                disabled={templatePending}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={(event) => {
                  event.preventDefault();
                  if (deletingTemplate) void removeTemplate(deletingTemplate);
                }}
              >
                {t("deleteTemplate")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageBody>
    </>
  );
}
