"use client";

import { Archive, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import {
  archiveSpaceAction,
  createTemplateAction,
  removeSpaceMemberAction,
  restorePageAction,
  restoreSpaceAction,
  setSpaceMemberAction,
  updateSpaceAction,
} from "@/app/actions/wiki";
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
};

const SECTION_TITLE = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

export function SpaceSettingsClient(props: SpaceSettingsClientProps) {
  const { workspaceSlug, workspaceId, spaceKey, canManage } = props;
  const router = useRouter();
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

  const saveGeneral = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    const result = await updateSpaceAction({
      workspaceId,
      spaceKey,
      name: name.trim(),
      description: description.trim() || null,
      icon: icon.trim() || null,
      defaultAccess: access,
    });
    setSaving(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? "Something went wrong");
      return;
    }
    toast.success("Space settings saved");
    router.refresh();
  };

  const setMemberRole = async (id: string, role: AccessRole) => {
    const result = await setSpaceMemberAction({ workspaceId, spaceKey, userId: id, access: role });
    if (!result.ok) {
      toast.error(result.error?.message ?? "Something went wrong");
      return;
    }
    toast.success("Access updated");
    router.refresh();
  };

  const removeMember = async (id: string) => {
    const result = await removeSpaceMemberAction({ workspaceId, spaceKey, userId: id });
    if (!result.ok) {
      toast.error(result.error?.message ?? "Something went wrong");
      return;
    }
    toast.success("Member removed from space");
    router.refresh();
  };

  const restorePage = async (pageId: string, title: string) => {
    setBusyPageId(pageId);
    const result = await restorePageAction({ workspaceId, spaceKey, pageId });
    setBusyPageId(null);
    if (!result.ok) {
      toast.error(result.error?.message ?? "Something went wrong");
      return;
    }
    toast.success(`Restored ${title}`);
    router.refresh();
  };

  const archiveSpace = async () => {
    setArchiving(true);
    const result = await archiveSpaceAction({ workspaceId, spaceKey });
    setArchiving(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? "Something went wrong");
      return;
    }
    setArchiveOpen(false);
    toast.success("Space archived");
    router.push(`/w/${workspaceSlug}/wiki`);
  };

  const restoreSpace = async () => {
    setRestoring(true);
    const result = await restoreSpaceAction({ workspaceId, spaceKey });
    setRestoring(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? "Something went wrong");
      return;
    }
    toast.success("Space restored");
    router.refresh();
  };

  const createTemplate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreatingTemplate(true);
    const result = await createTemplateAction({
      workspaceId,
      name: templateName,
      description: templateDescription || null,
      contentJson: null,
    });
    setCreatingTemplate(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? "Something went wrong");
      return;
    }
    setTemplateName("");
    setTemplateDescription("");
    toast.success(`Template “${result.data.name}” created`);
    router.refresh();
  };

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <PageHeader title="Space settings" meta={spaceKey} />

      {!canManage ? (
        <Alert variant="info">
          <AlertTitle>View-only access</AlertTitle>
          <AlertDescription>You can read these settings, but a space admin or workspace owner must make changes.</AlertDescription>
        </Alert>
      ) : null}

      <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
        <h2 className="text-lg font-semibold">General</h2>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => void saveGeneral(event)}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-name">Name</Label>
            <Input id="settings-name" value={name} onChange={(event) => setName(event.target.value)} disabled={!canManage} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-key">Key</Label>
            <Input id="settings-key" value={spaceKey} readOnly disabled />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-icon">Icon (emoji)</Label>
            <Input id="settings-icon" value={icon} onChange={(event) => setIcon(event.target.value)} disabled={!canManage} maxLength={4} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-access">Default access for members</Label>
            <Select
              value={access}
              onValueChange={(value) => setAccess(value === "none" || value === "view" || value === "edit" ? value : "view")}
              disabled={!canManage}
            >
              <SelectTrigger id="settings-access">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No access</SelectItem>
                <SelectItem value="view">Can view</SelectItem>
                <SelectItem value="edit">Can edit</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="settings-description">Description</Label>
            <Textarea
              id="settings-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={!canManage}
            />
          </div>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" disabled={!canManage || saving}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>Access</h2>
        <SpaceAccessTable
          title={null}
          members={props.members}
          onChange={canManage ? (id: string, role: AccessRole) => void setMemberRole(id, role) : undefined}
          onRemove={canManage ? (id) => void removeMember(id) : undefined}
          onInvite={canManage ? () => toast.info("Invites are managed from workspace settings → Members") : undefined}
          className={canManage ? undefined : "pointer-events-none opacity-60"}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>Archived pages</h2>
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
                  <RotateCcw className="size-4" /> Restore
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No archived pages in this space." />
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>Page templates</h2>
        <form className="flex max-w-lg flex-col gap-2" onSubmit={(event) => void createTemplate(event)}>
          <Label htmlFor="template-name">Template name</Label>
          <Input
            id="template-name"
            value={templateName}
            maxLength={120}
            required
            onChange={(event) => setTemplateName(event.target.value)}
          />
          <Label htmlFor="template-description">Description</Label>
          <Input
            id="template-description"
            value={templateDescription}
            maxLength={500}
            onChange={(event) => setTemplateDescription(event.target.value)}
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={!canManage || creatingTemplate || !templateName.trim()}>
              {creatingTemplate ? "Creating…" : "Create template"}
            </Button>
          </div>
        </form>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>Danger zone</h2>
        {props.archived ? (
          <Alert>
            <RotateCcw className="size-4" aria-hidden="true" />
            <AlertTitle>This space is archived</AlertTitle>
            <AlertDescription>
              Restore it to bring its pages back to the wiki tree.
              <Button size="sm" className="mt-2" disabled={!canManage || restoring} onClick={() => void restoreSpace()}>
                {restoring ? "Restoring…" : "Restore space"}
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <Alert variant="destructive">
            <AlertTitle>Archive this space</AlertTitle>
            <AlertDescription>
              The space and its pages leave the wiki tree.
              <Button variant="destructive" size="sm" className="mt-2" disabled={!canManage} onClick={() => setArchiveOpen(true)}>
                Archive space
              </Button>
            </AlertDescription>
          </Alert>
        )}
      </section>

      <AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive {props.spaceName}?</AlertDialogTitle>
            <AlertDialogDescription>Members will no longer see this space. Its pages remain in history.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={archiving}
              onClick={() => void archiveSpace()}
            >
              {archiving ? "Archiving…" : "Archive space"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
