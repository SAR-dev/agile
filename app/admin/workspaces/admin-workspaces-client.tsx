"use client";

import { MoreHorizontal, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  adminCreateWorkspaceAction,
  adminResendSetupEmailAction,
  adminSetWorkspaceArchivedAction,
  adminSetWorkspaceOwnerAction,
  adminSetWorkspaceQuotaAction,
} from "@/app/actions/admin";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AdminWorkspaceOwner } from "@/lib/admin/service";
import { formatBytes } from "@/lib/format/bytes";
import { useAdminAction } from "../use-admin-action";

type Row = {
  id: string;
  slug: string;
  name: string;
  archived: boolean;
  canOpen: boolean;
  quotaBytes: number | null;
  owners: AdminWorkspaceOwner[];
  setupPending: boolean;
  members: number;
  projects: number;
  tickets: number;
  storageBytes: number;
};

const MB = 1048576;

/** The first owner (active ones sort first) plus "+N"; a warning when none of them can run the workspace. */
function OwnersCell({ owners }: { owners: AdminWorkspaceOwner[] }) {
  const t = useTranslations("admin");
  const [first, ...others] = owners;
  const describe = (owner: AdminWorkspaceOwner) => {
    const contact = t("ownerContact", { name: owner.name, email: owner.email });
    return owner.status === "active" ? contact : `${contact} (${t(`ownerStatus.${owner.status}`)})`;
  };
  return (
    <div className="flex flex-col gap-0.5">
      {first ? (
        <div title={owners.map(describe).join("\n")}>
          <div className="flex items-center gap-1.5 text-sm">
            <span className="truncate">{first.name}</span>
            {others.length > 0 ? <span className="text-muted-foreground">+{others.length}</span> : null}
          </div>
          {others.length > 0 ? <span className="sr-only">{others.map(describe).join(", ")}</span> : null}
        </div>
      ) : null}
      {first?.status === "active" ? null : <span className="text-sm text-destructive">{t("noOwner")}</span>}
    </div>
  );
}

export function AdminWorkspacesClient({ workspaces }: { workspaces: Row[] }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [archiving, setArchiving] = useState<Row | null>(null);
  const [editingQuota, setEditingQuota] = useState<Row | null>(null);
  const [settingOwner, setSettingOwner] = useState<Row | null>(null);
  const [newOwnerEmail, setNewOwnerEmail] = useState("");
  const [newOwnerName, setNewOwnerName] = useState("");
  const [ownerErrors, setOwnerErrors] = useState<Record<string, string>>({});
  const [quotaMb, setQuotaMb] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [created, setCreated] = useState<{ slug: string; name: string; emailed: boolean } | null>(null);
  const [resendPending, startResend] = useTransition();
  const [wsName, setWsName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [createPending, startCreate] = useTransition();
  const { run, pending } = useAdminAction();

  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});

  function submitCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (createPending) return;
    startCreate(async () => {
      const result = await adminCreateWorkspaceAction({ name: wsName, ownerEmail, ownerName });
      if (!result.ok) {
        const fields = result.error.fields ?? {};
        setCreateErrors(fields);
        if (Object.keys(fields).length === 0) {
          toast.error(result.error.message);
        } else {
          setTimeout(() => {
            const firstId = fields.name ? "ws-name" : fields.ownerEmail ? "ws-owner-email" : "ws-owner-name";
            document.getElementById(firstId)?.focus();
          }, 0);
        }
        return;
      }
      setCreateErrors({});
      setCreated(result.data);
      setWsName("");
      setOwnerEmail("");
      setOwnerName("");
      router.refresh();
    });
  }

  function resendFor(workspace: Row) {
    run(
      async () => {
        const result = await adminResendSetupEmailAction({ slug: workspace.slug });
        if (result.ok && !result.data.emailed) {
          return { ok: false as const, error: { code: "error", message: t("setupEmailFailed") } };
        }
        return result;
      },
      t("setupResent", { name: workspace.name }),
    );
  }

  function openSetOwner(workspace: Row) {
    setNewOwnerEmail("");
    setNewOwnerName("");
    setOwnerErrors({});
    setSettingOwner(workspace);
  }

  function openQuota(workspace: Row) {
    setQuotaMb(workspace.quotaBytes ? String(Math.round(workspace.quotaBytes / MB)) : "");
    setEditingQuota(workspace);
  }

  // The setup link exists only in the owner's inbox: showing it here would
  // hand over the owner account. When delivery fails, a fresh link is emailed.
  function resendSetup() {
    if (!created || resendPending) return;
    startResend(async () => {
      const result = await adminResendSetupEmailAction({ slug: created.slug });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      if (!result.data.emailed) {
        toast.error(t("setupEmailFailed"));
        return;
      }
      setCreated({ ...created, emailed: true });
    });
  }

  const quotaValue = Number(quotaMb);
  const quotaInvalid = quotaMb.trim() !== "" && (!Number.isFinite(quotaValue) || quotaValue < 1);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="size-4" aria-hidden="true" /> {t("newWorkspace")}
        </Button>
      </div>

      {workspaces.length === 0 ? (
        <EmptyState title={t("noWorkspacesAdmin")} />
      ) : (
        <div className="rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-3">{t("workspace")}</TableHead>
                <TableHead className="min-w-36 max-md:hidden">{t("owners")}</TableHead>
                <TableHead className="text-right max-md:hidden">{t("members")}</TableHead>
                <TableHead className="text-right max-lg:hidden">{t("projects")}</TableHead>
                <TableHead className="text-right max-lg:hidden">{t("tickets")}</TableHead>
                <TableHead className="min-w-40 max-sm:hidden">{t("attachments")}</TableHead>
                <TableHead className="pr-3 text-right">
                  <span className="sr-only">{t("actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {workspaces.map((workspace) => (
                <TableRow key={workspace.id} data-workspace-slug={workspace.slug} className="h-12">
                  <TableCell className="max-w-0 min-w-40 pl-3">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">{workspace.name}</span>
                      {workspace.archived ? <Lozenge tone="danger">{t("archived")}</Lozenge> : null}
                    </div>
                    {workspace.canOpen ? (
                      <Link
                        href={`/w/${workspace.slug}`}
                        className="font-mono text-xs text-muted-foreground hover:text-foreground hover:underline"
                      >
                        {workspace.slug}
                      </Link>
                    ) : (
                      <span className="font-mono text-xs text-muted-foreground">{workspace.slug}</span>
                    )}
                    {/* Below md the Owners column is hidden; keep the owner (or the warning) visible under the slug. */}
                    <div className="mt-0.5 flex items-center gap-1 text-xs md:hidden" data-mobile-owners>
                      {workspace.owners[0]?.status === "active" ? (
                        <span className="truncate text-muted-foreground">
                          {workspace.owners[0].name}
                          {workspace.owners.length > 1 ? ` +${workspace.owners.length - 1}` : ""}
                        </span>
                      ) : (
                        <span className="text-destructive">{t("noOwner")}</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="max-md:hidden">
                    <OwnersCell owners={workspace.owners} />
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums max-md:hidden">{workspace.members}</TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums max-lg:hidden">{workspace.projects}</TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums max-lg:hidden">{workspace.tickets}</TableCell>
                  <TableCell className="max-sm:hidden">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs text-muted-foreground">
                        {workspace.quotaBytes
                          ? t("storageOf", { used: formatBytes(workspace.storageBytes), quota: formatBytes(workspace.quotaBytes) })
                          : `${formatBytes(workspace.storageBytes)}${t("noLimit")}`}
                      </span>
                      {workspace.quotaBytes ? (
                        <Progress
                          value={workspace.storageBytes}
                          max={workspace.quotaBytes}
                          aria-label={t("storageUsedBy", { name: workspace.name })}
                          indicatorClassName={workspace.storageBytes >= workspace.quotaBytes ? "bg-destructive" : undefined}
                        />
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="pr-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {workspace.archived ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={pending}
                          onClick={() =>
                            run(
                              () => adminSetWorkspaceArchivedAction({ slug: workspace.slug, archived: false }),
                              t("restored", { name: workspace.name }),
                            )
                          }
                        >
                          {t("restore")}
                        </Button>
                      ) : (
                        <Button size="sm" variant="secondary" disabled={pending} onClick={() => setArchiving(workspace)}>
                          {t("archive")}
                        </Button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon-sm" variant="ghost" aria-label={t("moreActionsFor", { name: workspace.name })}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => openSetOwner(workspace)}>{t("setOwner")}</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => openQuota(workspace)}>{t("setAttachmentQuota")}</DropdownMenuItem>
                          {workspace.setupPending ? (
                            <DropdownMenuItem onSelect={() => resendFor(workspace)}>{t("resendSetup")}</DropdownMenuItem>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <AlertDialog open={archiving !== null} onOpenChange={(open) => !open && setArchiving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("archiveTitle", { name: archiving?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("archiveDescription", { count: archiving?.members ?? 0 })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                if (!archiving) return;
                const target = archiving;
                run(
                  () => adminSetWorkspaceArchivedAction({ slug: target.slug, archived: true }),
                  t("archivedToast", { name: target.name }),
                  () => setArchiving(null),
                );
              }}
            >
              {t("archiveWorkspace")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={editingQuota !== null} onOpenChange={(open) => !open && setEditingQuota(null)}>
        <DialogContent>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!editingQuota || quotaInvalid) return;
              const target = editingQuota;
              run(
                () => adminSetWorkspaceQuotaAction({ slug: target.slug, quotaBytes: quotaValue > 0 ? Math.round(quotaValue * MB) : null }),
                quotaValue > 0 ? t("quotaSet", { name: target.name, mb: quotaValue }) : t("quotaRemoved", { name: target.name }),
                () => setEditingQuota(null),
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>{t("quotaTitle", { name: editingQuota?.name ?? "" })}</DialogTitle>
              <DialogDescription>
                {editingQuota ? t("quotaUsedNow", { size: formatBytes(editingQuota.storageBytes) }) : ""}
                {t("quotaLeaveEmpty")}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="quota-mb" className="text-xs font-medium">
                {t("quotaMb")}
              </Label>
              <Input
                id="quota-mb"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={quotaMb}
                onChange={(event) => setQuotaMb(event.target.value)}
                aria-invalid={quotaInvalid}
                aria-describedby={quotaInvalid ? "quota-error" : undefined}
                placeholder={t("noLimitPlaceholder")}
              />
              {quotaInvalid ? (
                <p id="quota-error" role="alert" className="text-xs text-destructive">
                  {t("quotaInvalid")}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setEditingQuota(null)}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={pending || quotaInvalid}>
                {t("saveQuota")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={settingOwner !== null}
        onOpenChange={(open) => {
          if (open || pending) return;
          setSettingOwner(null);
          setOwnerErrors({});
        }}
      >
        <DialogContent>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!settingOwner) return;
              const target = settingOwner;
              const email = newOwnerEmail.trim();
              const name = newOwnerName.trim();
              run(
                () => adminSetWorkspaceOwnerAction({ slug: target.slug, email, name: name || undefined }),
                t("ownerSet", { email }),
                () => setSettingOwner(null),
                (error) => setOwnerErrors(error.fields ?? {}),
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>{t("setOwnerTitle", { name: settingOwner?.name ?? "" })}</DialogTitle>
              <DialogDescription>{t("setOwnerHint")}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="set-owner-email" className="text-xs font-medium">
                {t("ownerEmail")}
              </Label>
              <Input
                id="set-owner-email"
                type="email"
                value={newOwnerEmail}
                disabled={pending}
                aria-invalid={ownerErrors.email ? true : undefined}
                aria-describedby={ownerErrors.email ? "set-owner-email-error" : undefined}
                onChange={(event) => {
                  setNewOwnerEmail(event.target.value);
                  setOwnerErrors((prev) => ({ ...prev, email: "" }));
                }}
                required
              />
              <p id="set-owner-email-error" role={ownerErrors.email ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                {ownerErrors.email ?? ""}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="set-owner-name" className="text-xs font-medium">
                {t("ownerName")}
              </Label>
              <Input
                id="set-owner-name"
                value={newOwnerName}
                disabled={pending}
                maxLength={80}
                aria-invalid={ownerErrors.name ? true : undefined}
                aria-describedby={ownerErrors.name ? "set-owner-name-error" : undefined}
                onChange={(event) => {
                  setNewOwnerName(event.target.value);
                  setOwnerErrors((prev) => ({ ...prev, name: "" }));
                }}
              />
              <p
                id="set-owner-name-error"
                role={ownerErrors.name ? "alert" : undefined}
                className={ownerErrors.name ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
              >
                {ownerErrors.name || t("setOwnerNameHint")}
              </p>
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={() => setSettingOwner(null)}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
                {t("setOwnerSubmit")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!open && createPending) return;
          setCreateOpen(open);
          if (!open) setCreated(null);
        }}
      >
        <DialogContent>
          {created ? (
            <div className="grid gap-4">
              <DialogHeader>
                <DialogTitle>{t("setupLinkTitle", { workspace: created.name })}</DialogTitle>
                {created.emailed ? (
                  <DialogDescription>{t("setupLinkHint")}</DialogDescription>
                ) : (
                  <p role="alert" className="text-sm text-destructive">
                    {t("setupEmailFailed")}
                  </p>
                )}
              </DialogHeader>
              <p className="text-xs text-muted-foreground">{t("createdSlug", { slug: created.slug })}</p>
              <DialogFooter>
                {created.emailed ? null : (
                  <Button type="button" variant="secondary" disabled={resendPending} onClick={resendSetup}>
                    {t("resendSetup")}
                  </Button>
                )}
                <Button onClick={() => setCreateOpen(false)}>{t("done")}</Button>
              </DialogFooter>
            </div>
          ) : (
            <form className="grid gap-4" onSubmit={submitCreate}>
              <DialogHeader>
                <DialogTitle>{t("newWorkspace")}</DialogTitle>
                <DialogDescription>{t("createWorkspaceDescription")}</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ws-name" className="text-xs font-medium">
                  {t("workspaceName")}
                </Label>
                <Input
                  id="ws-name"
                  value={wsName}
                  disabled={createPending}
                  aria-invalid={createErrors.name ? true : undefined}
                  aria-describedby={createErrors.name ? "ws-name-error" : undefined}
                  onChange={(event) => {
                    setWsName(event.target.value);
                    setCreateErrors((prev) => ({ ...prev, name: "" }));
                  }}
                  maxLength={80}
                  required
                />
                <p id="ws-name-error" role={createErrors.name ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                  {createErrors.name ?? ""}
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ws-owner-email" className="text-xs font-medium">
                  {t("ownerEmail")}
                </Label>
                <Input
                  id="ws-owner-email"
                  type="email"
                  value={ownerEmail}
                  disabled={createPending}
                  aria-invalid={createErrors.ownerEmail ? true : undefined}
                  aria-describedby={createErrors.ownerEmail ? "ws-owner-email-error" : undefined}
                  onChange={(event) => {
                    setOwnerEmail(event.target.value);
                    setCreateErrors((prev) => ({ ...prev, ownerEmail: "" }));
                  }}
                  required
                />
                <p
                  id="ws-owner-email-error"
                  role={createErrors.ownerEmail ? "alert" : undefined}
                  className="min-h-4 text-xs text-destructive"
                >
                  {createErrors.ownerEmail ?? ""}
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ws-owner-name" className="text-xs font-medium">
                  {t("ownerName")}
                </Label>
                <Input
                  id="ws-owner-name"
                  value={ownerName}
                  disabled={createPending}
                  aria-invalid={createErrors.ownerName ? true : undefined}
                  aria-describedby={createErrors.ownerName ? "ws-owner-name-error" : undefined}
                  onChange={(event) => {
                    setOwnerName(event.target.value);
                    setCreateErrors((prev) => ({ ...prev, ownerName: "" }));
                  }}
                  maxLength={80}
                  required
                />
                <p
                  id="ws-owner-name-error"
                  role={createErrors.ownerName ? "alert" : undefined}
                  className="min-h-4 text-xs text-destructive"
                >
                  {createErrors.ownerName ?? ""}
                </p>
              </div>
              <DialogFooter>
                <Button type="button" variant="secondary" disabled={createPending} onClick={() => setCreateOpen(false)}>
                  {t("cancel")}
                </Button>
                <Button type="submit" disabled={createPending} aria-busy={createPending || undefined}>
                  {t("createWorkspaceSubmit")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
