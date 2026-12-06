"use client";

import { Archive, RotateCcw } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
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
  spaceKey: string;
  spaceName: string;
  description: string;
  icon: string;
  defaultAccess: "none" | "view" | "edit";
  members: SpaceMember[];
  archivedPages: { id: string; title: string }[];
  canManage: boolean;
};

const SECTION_TITLE = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

export function SpaceSettingsClient(props: SpaceSettingsClientProps) {
  const { spaceKey, canManage } = props;
  const [name, setName] = React.useState(props.spaceName);
  const [description, setDescription] = React.useState(props.description);
  const [icon, setIcon] = React.useState(props.icon);
  const [access, setAccess] = React.useState(props.defaultAccess);
  const [members, setMembers] = React.useState<SpaceMember[]>(props.members);
  const [archived, setArchived] = React.useState(props.archivedPages);
  const [archiveOpen, setArchiveOpen] = React.useState(false);

  return (
    <div className="flex flex-col gap-6 p-5">
      <PageHeader title="Space settings" meta={spaceKey} />

      {!canManage ? (
        <Alert variant="info">
          <AlertTitle>View-only access</AlertTitle>
          <AlertDescription>You can read these settings, but a space admin or workspace owner must make changes.</AlertDescription>
        </Alert>
      ) : null}

      <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
        <h2 className="text-lg font-semibold">General</h2>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            toast.success("Space settings saved");
          }}
        >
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
            <Button type="submit" disabled={!canManage}>
              Save changes
            </Button>
          </div>
        </form>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>Access</h2>
        <SpaceAccessTable
          title={null}
          members={members}
          onChange={(id: string, role: AccessRole) => {
            setMembers((current) => current.map((member) => (member.id === id ? { ...member, role } : member)));
            toast.success(`Access updated to ${role}`);
          }}
          onRemove={(id) => {
            setMembers((current) => current.filter((member) => member.id !== id));
            toast.success("Member removed from space");
          }}
          onInvite={() => toast.success("Invite link copied")}
          className={canManage ? undefined : "pointer-events-none opacity-60"}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={SECTION_TITLE}>Archived pages</h2>
        {archived.length ? (
          <ul className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
            {archived.map((page) => (
              <li key={page.id} className="flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent">
                <Archive className="size-4 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{page.title}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!canManage}
                  onClick={() => {
                    setArchived((current) => current.filter((item) => item.id !== page.id));
                    toast.success(`Restored ${page.title}`);
                  }}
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
        <h2 className={SECTION_TITLE}>Danger zone</h2>
        <Alert variant="destructive">
          <AlertTitle>Archive this space</AlertTitle>
          <AlertDescription>
            The space and its pages leave the wiki tree. You can restore it later from workspace settings.
            <Button variant="destructive" size="sm" className="mt-2" disabled={!canManage} onClick={() => setArchiveOpen(true)}>
              Archive space
            </Button>
          </AlertDescription>
        </Alert>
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
              onClick={() => toast.success("Space archived")}
            >
              Archive space
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
