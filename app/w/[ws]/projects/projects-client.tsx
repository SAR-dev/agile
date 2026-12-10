"use client";

import { Plus, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { createProjectAction, toggleStarAction } from "@/app/actions/projects";
import { PageHeader } from "@/components/shell/page-header";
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
import { cn } from "@/lib/utils";

type ProjectRow = {
  id: string;
  key: string;
  name: string;
  archived: boolean;
  starred: boolean;
  lead: { id: string; name: string };
  sprint: { name: string; pointsCompleted: number; pointsCommitted: number } | null;
  openIssues: number;
  lastUpdated: string;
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
}: {
  rows: ProjectRow[];
  leads: { id: string; name: string }[];
  role: "owner" | "member";
  base: string;
  workspaceId: string;
}) {
  const router = useRouter();
  const t = useTranslations("projects");
  const nav = useTranslations("nav");
  const te = useTranslations("enums");
  const [showArchived, setShowArchived] = useState(false);
  const [starred, setStarred] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.map((row) => [row.id, row.starred])));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [leadId, setLeadId] = useState(leads[0]?.id ?? "");

  const visible = rows.filter((row) => showArchived || !row.archived);

  async function toggleStar(row: ProjectRow) {
    const next = !starred[row.id];
    const result = await toggleStarAction({ workspaceId, targetType: "project", targetId: row.id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setStarred((current) => ({ ...current, [row.id]: next }));
    toast.success(next ? t("starredToast", { name: row.name }) : t("unstarredToast", { name: row.name }));
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const projectName = name.trim();
    const projectKey = key.trim().toUpperCase();
    const result = await createProjectAction({ workspaceId, key: projectKey, name: projectName, leadId: leadId || null });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("created"), { description: `${result.data.name} (${result.data.key})` });
    setName("");
    setKey("");
    setDialogOpen(false);
    router.refresh();
  }

  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <PageHeader
        title={nav("projects")}
        meta={t("activeCount", { count: rows.filter((row) => !row.archived).length })}
        actions={
          <>
            <div className="flex items-center gap-2">
              <Checkbox id="show-archived" checked={showArchived} onCheckedChange={(value) => setShowArchived(value === true)} />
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
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{t("create")}</DialogTitle>
                    <DialogDescription>{t("createDescription")}</DialogDescription>
                  </DialogHeader>
                  <form onSubmit={createProject} className="grid gap-3">
                    <div className="grid gap-1">
                      <Label htmlFor="project-name">{t("name")}</Label>
                      <Input id="project-name" value={name} onChange={(event) => setName(event.target.value)} required />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor="project-key">{t("key")}</Label>
                      <Input id="project-key" value={key} onChange={(event) => setKey(event.target.value)} maxLength={10} required />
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
                    <DialogFooter>
                      <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                        {t("cancel")}
                      </Button>
                      <Button type="submit">{t("submit")}</Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            ) : null}
          </>
        }
      />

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
                <TableHead className="w-20">{t("openIssuesColumn")}</TableHead>
                <TableHead className="w-24">{t("lastUpdatedColumn")}</TableHead>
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
                        aria-label={starred[row.id] ? t("unstar", { name: row.name }) : t("star", { name: row.name })}
                        onClick={() => toggleStar(row)}
                      >
                        <Star className={cn("size-4", starred[row.id] && "fill-current text-primary")} aria-hidden="true" />
                      </Button>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{row.key}</TableCell>
                    <TableCell>
                      <Link href={`${base}/p/${row.key}/board`} className="font-medium hover:underline">
                        {row.name}
                        {row.archived ? <Lozenge className="ml-2">{t("archived")}</Lozenge> : null}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        <UserAvatar name={row.lead.name} id={row.lead.id} className="size-6" />
                        <span>{row.lead.name}</span>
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
                    <TableCell className="font-mono text-xs">{row.openIssues}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{row.lastUpdated}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </main>
  );
}
